import type { Transaction } from '@/types';
import type { Insight, MovementPage } from '@/lib/inventory/monitor';
import { stockScale, stockUnits } from '@/lib/inventory/stock';
import { orderQuantities } from '@/lib/purchases/orderProgress';
import { depletion, expectedUnits, expiryDays, type Model } from '@/lib/inventory/forecast';
import { invoiceLine } from '@/lib/sales/invoice';

export type Supply = { units: number; overdue: number; unknown: boolean };
export type SupplyPage = Omit<MovementPage, 'entries'> & { entries: [string, Supply][] };
export type Policy = { lead: number; safety: number; cycle: number };
export const defaults: Policy = { lead: 7, safety: 3, cycle: 14 };

function safe(value: number) {
  if (!Number.isSafeInteger(value)) throw new Error('Quantity or total outside supported range');
  return value;
}

export function mergeSupply(target: Map<string, Supply>, id: string, delta: Supply) {
  const prior = target.get(id);
  if (!prior) target.set(id, { ...delta });
  else {
    prior.units = safe(prior.units + delta.units);
    prior.overdue = safe(prior.overdue + delta.overdue);
    prior.unknown ||= delta.unknown;
  }
}

export function openSupply(records: Transaction[], today: string) {
  const result = new Map<string, Supply>();
  for (const order of records) {
    if (order.type !== 'purchase_order' || !['sent', 'partially_billed'].includes(order.status)) continue;
    let remaining: number[] | undefined;
    try {
      const amounts = orderQuantities(order);
      if (order.status === 'partially_billed' ? amounts.received.some(Boolean) && amounts.remaining.some(Boolean)
        : !amounts.received.some(Boolean)) remaining = amounts.remaining;
    } catch { /* Inconsistent receipts need manual review. */ }
    order.items.forEach(({ itemId }, i) => {
      if (!itemId || itemId === 'walk-in') return;
      const units = remaining?.[i] ?? 0;
      if (units || !remaining) mergeSupply(result, itemId, {
        units, overdue: order.dueDate && order.dueDate.slice(0, 10) < today ? units : 0, unknown: !remaining,
      });
    });
  }
  return result;
}

export type Recommendation = {
  row: Insight; incoming: number; overdue: number; quantity: number; days: number | null;
  cents: number | null; reason: string;
};

export type ForecastPolicy = { models: Map<string, Model>; today: string };

function recommend(row: Insight, supply: Supply | undefined, policy: Policy, forecast?: ForecastPolicy): Recommendation {
  const { item } = row;
  const pending = supply?.units ?? 0;
  const base = { row, incoming: pending / stockScale, overdue: (supply?.overdue ?? 0) / stockScale };
  const review = (reason: string) => ({ ...base, quantity: 0, days: null, cents: null, reason });
  if (row.issue || supply?.unknown) return review(row.issue || 'Check partial receipts');
  const model = forecast?.models.get(item.id);
  if (forecast) {
    const shelf = expiryDays(item.batchExpiry, forecast.today);
    if (Number.isNaN(shelf)) return review('Check expiry date');
    if (shelf <= policy.lead + policy.safety + policy.cycle) return review('Review expiry and source a fresh batch');
    if (!model) return review('Insufficient history for forecast');
  }
  const floor = stockUnits(item.lowStockAlertLimit ?? 0);
  if (floor < 0) return review('Check minimum stock');
  const position = safe(stockUnits(row.onHand) + pending);
  const net = Math.max(0, stockUnits(row.sold) - stockUnits(row.credits));
  // Keep thresholds in millionths. Round only the final shortfall to the order unit.
  const demand = (days: number) => model ? expectedUnits(model, days) : Math.ceil(safe(net * days) / 30);
  const trigger = Math.max(floor, demand(policy.lead + policy.safety));
  const target = Math.max(safe(floor + demand(policy.cycle)), demand(policy.lead + policy.safety + policy.cycle));
  const shortfall = position <= trigger ? Math.max(0, target - position) : 0;
  const step = ['PCS', 'BOX', 'NOS', 'PIECE', 'UNIT'].includes(item.unit?.trim().toUpperCase()) ? stockScale : 1;
  const quantity = safe(Math.ceil(shortfall / step) * step) / stockScale;
  const days = quantity ? 0 : model ? Math.min(
    depletion(model, position - floor, 365) ?? 366,
    (depletion(model, position, 365 + policy.lead + policy.safety) ?? 366 + policy.lead + policy.safety) - policy.lead - policy.safety,
  ) : net ? Math.floor(safe((position - trigger) * 30) / net) : null;
  let cents = null;
  if (quantity && item.purchasePrice > 0) {
    try {
      const line = invoiceLine({ quantity, rate: item.purchasePrice, discount: 0, taxRate: item.taxRate });
      cents = safe(line.net + line.tax);
    } catch { /* Price or tax missing. Keep quantity visible. */ }
  }
  return { ...base, quantity, days, cents, reason: '' };
}

export function purchasePlan(rows: Insight[], supply: Map<string, Supply>, policy: Policy, forecast?: ForecastPolicy) {
  const { lead, safety, cycle } = policy;
  if (![lead, safety, cycle].every(n => Number.isInteger(n) && n >= 0 && n <= 365) || cycle < 1)
    throw new Error('Invalid planning horizon');
  let total = 0, missing = 0, buy = 0, follow = 0, review = 0;
  const lines: Recommendation[] = [];
  for (const row of rows) {
    let line: Recommendation;
    try { line = recommend(row, supply.get(row.item.id), policy, forecast); }
    catch { line = { row, incoming: 0, overdue: 0, quantity: 0, days: null, cents: null, reason: 'Check quantity range' }; }
    if (line.reason) review++;
    if (line.overdue) follow++;
    if (line.quantity) {
      buy++;
      if (line.cents === null) missing++;
      else total = safe(total + line.cents);
    }
    lines.push(line);
  }
  return { lines, buy, total, missing, follow, review };
}
