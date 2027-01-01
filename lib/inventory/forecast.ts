import { valueAtCost, type Insight, type Movement } from '@/lib/inventory/monitor';
import { stockScale, stockUnits } from '@/lib/inventory/stock';

export const methods = ['8-week average', '4-week average', 'Weekday pattern'] as const;
export type Model = {
  method: typeof methods[number]; weekly: number; prefix: number[];
  recent: number; previous: number; active: number; error: number | null;
};

function safe(n: number) {
  if (!Number.isSafeInteger(n)) throw new Error('Forecast exceeds the supported range.');
  return n;
}

// Offset is a number of days before today. Each slot represents a weekday
// relative to today (0 = today, 1 = tomorrow). Values are in millionths.
function windowStats(daily: Record<number, number>, offset: number) {
  const weekdays = Array<number>(7).fill(0);
  let recent = 0, previous = 0, active = 0, week = 0;
  for (let i = 1; i <= 56; i++) {
    const age = offset + i;
    const amount = daily[age] ?? 0;
    weekdays[(70 - age) % 7] += amount;
    week += amount;
    if (i % 7 === 0) {
      if (week > 0) active++;
      if (i <= 28) recent += week;
      else previous += week;
      week = 0;
    }
  }
  const net = safe(recent + previous);
  // Returns on quiet weekdays reduce the overall pace without producing
  // negative demand for a particular day.
  const positive = weekdays.reduce((n, q) => n + Math.max(0, q), 0);
  return { recent, previous, net, active, weekdays, positive };
}

function estimate(stats: ReturnType<typeof windowStats>, method: number, slot: number) {
  if (method === 0) return stats.net / 56;
  if (method === 1) return Math.max(0, stats.recent) / 28;
  return stats.net / 8 * (Math.max(0, stats.weekdays[slot]) / stats.positive);
}

export function forecastModel(daily?: Record<number, number>): Model | null {
  if (!daily) return null;
  const current = windowStats(daily, 0);
  if (current.active < 4 || current.recent <= 0 || current.net <= 0) return null;
  const training = windowStats(daily, 14);
  let method = 0, error: number | null = null;
  // Compare out-of-sample daily absolute errors, breaking ties in favour
  // of the longer average. Refit the selected method through yesterday.
  if (training.active >= 4 && training.net > 0) {
    let best = Infinity;
    for (let candidate = 0; candidate < methods.length; candidate++) {
      let loss = 0;
      for (let age = 1; age <= 14; age++) {
        loss += Math.abs((daily[age] ?? 0) - estimate(training, candidate, (70 - age) % 7));
      }
      if (loss < best) { method = candidate; best = loss; }
    }
    error = best / (14 * stockScale);
  }
  const prefix = [0];
  for (let day = 1; day <= 7; day++) prefix.push(prefix[day - 1] + estimate(current, method, day % 7));
  const { recent, previous, active } = current;
  return { method: methods[method], weekly: method === 1 ? recent / 4 : current.net / 8,
    prefix, recent, previous, active, error };
}

export function expectedUnits(model: Model, days: number) {
  return safe(Math.round(Math.floor(days / 7) * model.weekly + model.prefix[days % 7]));
}

// First day when cumulative demand reaches the available quantity.
export function depletion(model: Model, units: number, horizon: number) {
  if (units <= 0) return 0;
  if (expectedUnits(model, horizon) < units) return null;
  let lo = 1, hi = horizon;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (expectedUnits(model, mid) >= units) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

export function forecastModels(rows: Insight[], movements: Map<string, Movement>) {
  const result = new Map<string, Model>();
  for (const row of rows) {
    if (row.issue) continue;
    const model = forecastModel(movements.get(row.item.id)?.daily);
    if (model) result.set(row.item.id, model);
  }
  return result;
}

export function expiryDays(date: string | undefined, today: string) {
  if (!date) return Infinity;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date) return NaN;
  return (Date.parse(date) - Date.parse(today)) / 86400000;
}

export function forecastReport(rows: Insight[], models: Map<string, Model>, today: string, horizon: number) {
  let shortages = 0, expiry = 0, excess = 0, review = 0, exposed = 0, tied = 0, missing = 0;
  const lines = rows.map(row => {
    const { item, onHand } = row;
    const remaining = expiryDays(item.batchExpiry, today);
    const issue = row.issue || (Number.isNaN(remaining) ? 'Check expiry date' : '');
    const model = issue ? undefined : models.get(item.id);
    const stock = issue ? 0 : stockUnits(onHand);
    const expiring = stock > 0 && remaining <= horizon;
    const demand = model ? expectedUnits(model, horizon) : null;
    // With insufficient history, flag the whole batch for inspection only.
    const risk = expiring && (remaining <= 0 || model)
      ? Math.max(0, stock - (model ? expectedUnits(model, Math.max(0, remaining)) : 0)) : 0;
    const gap = demand === null ? 0 : Math.max(0, demand - stock + risk);
    const minimum = item.lowStockAlertLimit ?? 0;
    const surplus = demand === null || !Number.isFinite(minimum) ? 0 :
      Math.max(0, stock - risk - demand - Math.ceil(Math.max(0, minimum) * stockScale));
    const days = model ? (risk ? Math.max(0, remaining) : depletion(model, stock, horizon)) : null;
    const expiryAlert = expiring && (!model || risk > 0);
    const cost = valueAtCost(risk || surplus, item.purchasePrice);
    if (!model) review++;
    if (gap) shortages++;
    if (expiryAlert) expiry++;
    if (surplus) excess++;
    if (risk || surplus) {
      if (cost === null) missing++;
      else if (risk) exposed = safe(exposed + cost);
      else tied = safe(tied + cost);
    }
    return { row, model, issue, days, gap, risk, expiryAlert, surplus, cost, demand, remaining };
  });
  lines.sort((a, b) => Math.min(a.expiryAlert ? a.remaining : Infinity, a.days ?? Infinity)
    - Math.min(b.expiryAlert ? b.remaining : Infinity, b.days ?? Infinity));
  return { lines, shortages, expiry, excess, review, exposed, tied, missing };
}
