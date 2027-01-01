import type { Party, Transaction } from '@/types';
import type { Recommendation } from '@/lib/inventory/replenishment';
import type { MovementPage } from '@/lib/inventory/monitor';
import { invoiceLine, invoiceTotals, quantityUnits } from '@/lib/sales/invoice';
import { isPostedTransaction } from '@/lib/parties/ledger';
import { orderQuantities } from '@/lib/purchases/orderProgress';

type Price = { date: string; net: number; units: number };
type Sample = Price & { vendor: string; item: string; unit: string };
type Timing = { vendor: string; order: string; due?: string; billed?: string };
export type Evidence = { prices: Sample[]; timing: Timing[]; skipped: number };
export type SupplierPage = Omit<MovementPage, 'entries'> & Evidence;

function day(date?: string) {
  const part = date?.slice(0, 10);
  return part && /^\d{4}-\d{2}-\d{2}$/.test(part) && Number.isFinite(Date.parse(part)) &&
    new Date(part).toISOString().slice(0, 10) === part ? part : '';
}

// Only selected product observations and order timing fields leave the server.
export function evidence(records: Transaction[], ids: Set<string>, today: string): Evidence {
  const prices: Sample[] = [], timing: Timing[] = [];
  let skipped = 0;
  for (const record of records) {
    const vendor = record.partyId;
    const date = day(record.date);
    if (!vendor || vendor === 'walk-in' || !date || date > today || !Array.isArray(record.items)) continue;
    if (record.type === 'purchase_order') {
      const due = day(record.dueDate);
      if (record.status !== 'fully_billed' || !due || due < date || !record.orderReceivedUnits ||
        !record.items.some(line => ids.has(line.itemId))) continue;
      try {
        if (orderQuantities(record).remaining.every(n => !n)) timing.push({ vendor, order: record.id, due });
      } catch { /* Ignore inconsistent order progress. */ }
      continue;
    }
    if (record.type !== 'purchase_invoice' || !isPostedTransaction(record)) continue;
    record.items.forEach((line, index) => {
      if (!ids.has(line.itemId)) return;
      try {
        const unit = line.unit?.trim().toUpperCase();
        const units = quantityUnits(line.quantity);
        const net = invoiceLine(line).net;
        if (!unit || net <= 0 || Math.abs(net / 100 - line.netAmount) > 1e-9 || !Number.isFinite(line.netAmount) ||
          (record.returnedUnits && record.returnedUnits[index] !== 0)) { skipped++; return; }
        prices.push({ vendor, item: line.itemId, date, unit, units, net });
      } catch { skipped++; }
    });
    // A later partial receipt may contain only other products on the same order.
    if (record.linkedPurchaseBillId) timing.push({ vendor, order: record.linkedPurchaseBillId, billed: date });
  }
  return { prices, timing, skipped };
}

type Vendor = { prices: Map<string, Price[]>; orders: Map<string, Timing> };
export type History = Map<string, Vendor>;

function safe(value: number) {
  if (!Number.isSafeInteger(value)) throw new Error('Supplier totals exceed the supported range.');
  return value;
}

// Retain just two distinct purchase dates per vendor and product. Aggregate
// same-day purchases by quantity, including observations split across pages.
export function mergeEvidence(history: History, data: Evidence, units: Map<string, string>) {
  let skipped = data.skipped;
  function get(id: string) {
    let vendor = history.get(id);
    if (!vendor) {
      vendor = { prices: new Map(), orders: new Map() };
      history.set(id, vendor);
    }
    return vendor;
  }
  for (const sample of data.prices) {
    if (units.get(sample.item) !== sample.unit) { skipped++; continue; }
    const prices = get(sample.vendor).prices;
    const dates = prices.get(sample.item) ?? [];
    const prior = dates.find(p => p.date === sample.date);
    if (prior) {
      prior.net = safe(prior.net + sample.net);
      prior.units = safe(prior.units + sample.units);
    } else if (dates.length < 2 || dates[1].date < sample.date) {
      dates.splice(dates.length && dates[0].date > sample.date ? 1 : 0, 0, { ...sample });
      if (dates.length > 2) dates.pop();
      prices.set(sample.item, dates);
    }
  }
  for (const event of data.timing) {
    const orders = get(event.vendor).orders;
    const prior = orders.get(event.order);
    if (!prior) orders.set(event.order, { ...event });
    else {
      if (event.due) prior.due = event.due;
      if (event.billed && event.billed > (prior.billed ?? '')) prior.billed = event.billed;
    }
  }
  return skipped;
}

function rate(price: Price) {
  const units = BigInt(price.units);
  return safe(Number((BigInt(price.net) * BigInt(1000000) + units / BigInt(2)) / units)) / 100;
}

export type Quote = {
  id: string; name: string; total: number | null; difference: number | null; onTime: number; completed: number;
  rates: Map<string, { rate: number; previous?: number; date: string }>;
};

export function compareSuppliers(history: History, selected: Recommendation[], parties: Party[]) {
  const vendors = new Map(parties.filter(p => p.type === 'vendor').map(p => [p.id, p.name]));
  const lines = new Map(selected.map(line => [line.row.item.id, line]));
  const baseline = selected.some(line => line.cents === null) ? null : safe(selected.reduce((n, l) => n + (l.cents ?? 0), 0));
  const quotes: Quote[] = [];
  for (const [id, vendor] of history) {
    const name = vendors.get(id);
    if (!name) continue;
    const rates: Quote['rates'] = new Map();
    const costs = [];
    for (const [item, dates] of vendor.prices) {
      const line = lines.get(item);
      if (!line) continue;
      const amount = rate(dates[0]);
      if (!amount || !Number.isFinite(line.row.item.taxRate)) continue;
      costs.push(invoiceLine({ rate: amount, quantity: line.quantity, discount: 0, taxRate: line.row.item.taxRate }));
      rates.set(item, { rate: amount, date: dates[0].date, previous: dates[1] && rate(dates[1]) });
    }
    if (!rates.size) continue;
    let onTime = 0, completed = 0;
    for (const { billed, due } of vendor.orders.values()) {
      if (!billed || !due) continue;
      completed++;
      if (billed <= due) onTime++;
    }
    const total = rates.size === selected.length ? invoiceTotals(costs).totalCents : null;
    quotes.push({ id, name, rates, total, onTime, completed,
      difference: total !== null && baseline !== null ? baseline - total : null });
  }
  return quotes.sort((a, b) => (a.total ?? Infinity) - (b.total ?? Infinity) ||
    b.rates.size - a.rates.size || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
