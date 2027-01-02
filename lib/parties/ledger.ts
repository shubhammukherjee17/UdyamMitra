import type { Expense, Party, Transaction } from '@/types';
import type { TransactionReadScope } from '@/lib/transactions/access';

type Side = 'sales' | 'purchases';
type EntryType = 'sale_invoice' | 'purchase_invoice' | 'payment_in' | 'payment_out' | 'sales_credit_note' | 'purchase_debit_note';
type LedgerRow = { id: string; type: EntryType; date: string; number: string; debit: number; credit: number; runningBalance: number };
type Lot = { date: string; amount: number; side: Side };
type BalanceParty = Pick<Party, 'id' | 'openingBalance' | 'currentBalance'>;

export function isPurchaseDraft(row: Pick<Transaction, 'type' | 'status' | 'category' | 'items' | 'amountPaid' | 'purchaseRevision'>) {
  return row.type === 'purchase_invoice' && (row.status === 'draft' || (
    // Older OCR imports were labeled unpaid even though they contained no tracked or paid lines.
    row.status === 'unpaid' && !row.purchaseRevision && row.category === 'Scanned Receipt' &&
    row.amountPaid === 0 && row.items?.every(({ itemId }) => !itemId)
  ));
}

export function isPostedTransaction(row: Transaction) {
  return row.status !== 'draft' && row.status !== 'cancelled' && !isPurchaseDraft(row);
}

/** Net invoiced sales, including tax. Shared by the sales index and assistant. */
export function netSalesPaise(row: Transaction) {
  if (!isPostedTransaction(row)) return 0;
  if (row.type === 'sale_invoice') return moneyPaise(row.grandTotal);
  if (row.type === 'sales_credit_note') return -moneyPaise(row.grandTotal);
  return 0;
}

const indiaDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

export const bookToday = (now = new Date()) => indiaDate.format(now);

// Invoice dates are calendar fields. Collection timestamps are handled by cashDay.
export function bookDay(raw?: string) {
  const date = typeof raw === 'string' ? raw.slice(0, 10) : '';
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return '';
  const instant = Date.parse(date);
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === date ? date : '';
}

export function recordedPaise(value: number) {
  if (!Number.isFinite(value) || value < 0) return null;
  const scaled = value * 100;
  const rounded = Math.round(scaled + scaled * Number.EPSILON);
  return Number.isSafeInteger(rounded) ? rounded : null;
}

// Unsigned, after discounts, before tax. A missing header can be recovered
// only from complete net line values. Never subtract line discounts twice.
export function documentRevenue(row: Transaction): number | null {
  const discount = recordedPaise(row.discountTotal ?? 0);
  if (discount === null) return null;
  if (row.subTotal != null) {
    const subtotal = recordedPaise(row.subTotal);
    return subtotal === null || discount > subtotal ? null : subtotal - discount;
  }
  if (!row.items?.length) return null;
  let sum = 0;
  for (const line of row.items) {
    const amount = recordedPaise(line.netAmount);
    if (amount === null || !Number.isSafeInteger(sum += amount)) return null;
  }
  return sum;
}

// Old imports can lack a tax breakdown. Do not infer that missing tax was zero.
export function inconsistentTax(row: Transaction, base = documentRevenue(row)) {
  if (row.taxAmountTotal == null || row.grandTotal == null) return false;
  const tax = recordedPaise(row.taxAmountTotal);
  return base === null || tax === null || base + tax !== recordedPaise(row.grandTotal);
}

export const inventoryLoss = (row: Expense) => !!row.isInventoryLoss || row.paymentMethod === 'inventory_loss';

// Only call with a complete authorized snapshot. Never sum a page of search results.
export function assistantSales(rows: readonly Transaction[], now = new Date(), includePurchases = false) {
  const today = bookToday(now);
  const month = today.slice(0, 7);
  let all = 0, daily = 0, monthly = 0, documents = 0;
  const revenue: Record<'daily' | 'monthly' | 'all', number | null> = { daily: 0, monthly: 0, all: 0 };
  function include(period: keyof typeof revenue, amount: number | null) {
    const before = revenue[period];
    revenue[period] = before === null || amount === null || !Number.isSafeInteger(before + amount) ? null : before + amount;
  }
  let purchaseDocuments = 0, netPurchases = 0;
  for (const row of rows) {
    const purchase = row.type === 'purchase_invoice' || row.type === 'purchase_debit_note';
    if (purchase ? !includePurchases : row.type !== 'sale_invoice' && row.type !== 'sales_credit_note') continue;
    if (!isPostedTransaction(row)) continue;
    const date = bookDay(row.date);
    if (!date || recordedPaise(row.grandTotal) === null) return;
    if (inconsistentTax(row)) return;
    if (purchase) {
      if (date.startsWith(month)) {
        netPurchases += moneyPaise(row.grandTotal) * (row.type === 'purchase_invoice' ? 1 : -1);
        purchaseDocuments++;
        if (!Number.isSafeInteger(netPurchases)) return;
      }
      continue;
    }
    const amount = netSalesPaise(row);
    const base = documentRevenue(row);
    const signed = base === null ? null : row.type === 'sales_credit_note' ? -base : base;
    include('all', signed);
    if (date === today) include('daily', signed);
    if (date.startsWith(month)) include('monthly', signed);
    all += amount;
    if (date === today) daily += amount;
    if (date.startsWith(month)) {
      monthly += amount;
      documents++;
    }
    if (!Number.isSafeInteger(all) || !Number.isSafeInteger(daily) || !Number.isSafeInteger(monthly)) return;
  }
  return { today, month, all, daily, monthly, documents, netPurchases, purchaseDocuments, revenue };
}

export function recordedTax(rows: readonly Transaction[]) {
  let output = 0, input = 0;
  for (const row of rows) {
    if (!isPostedTransaction(row)) continue;
    const sales = row.type === 'sale_invoice' || row.type === 'sales_credit_note';
    if (!sales && row.type !== 'purchase_invoice' && row.type !== 'purchase_debit_note') continue;
    if (!Number.isFinite(row.taxAmountTotal) || !Number.isSafeInteger(Math.round(row.taxAmountTotal * 100))) return;
    const tax = moneyPaise(row.taxAmountTotal);
    if (sales) output += row.type === 'sale_invoice' ? tax : -tax;
    else input += row.type === 'purchase_invoice' ? tax : -tax;
    if (!Number.isSafeInteger(output) || !Number.isSafeInteger(input)) return;
  }
  if (!Number.isSafeInteger(output - input)) return;
  return { output: output / 100, input: input / 100, difference: (output - input) / 100 };
}

export function hasReturns(row: Pick<Transaction, 'returnedUnits'>) {
  return row.returnedUnits?.some(units => units > 0) ?? false;
}

export function isEditablePurchaseBill(row: Pick<Transaction, 'type' | 'status' | 'amountPaid' | 'returnedUnits'>) {
  return row.type === 'purchase_invoice' && (row.status === 'unpaid' || row.status === 'draft') && !(row.amountPaid > 0) && !hasReturns(row);
}

// Older paid documents can omit amountPaid. An explicit zero is authoritative.
export function postedPaymentPaise(row: Transaction) {
  if (!isPostedTransaction(row)) return 0;
  return Math.max(0, moneyPaise(row.amountPaid ?? (row.status === 'paid' ? row.grandTotal : 0)));
}

// Check links before filtering by period or removing drafts and cancellations.
export function excludeVoidedPayments(rows: Transaction[]) {
  const excluded = new Map<string, Transaction>();
  for (const row of rows) {
    if (isCharge(row) && !isPostedTransaction(row)) excluded.set(row.id, row);
  }
  if (!excluded.size) return rows;
  return rows.filter(row => {
    const charge = row.linkedInvoiceId ? excluded.get(row.linkedInvoiceId) : undefined;
    return !charge || charge.partyId !== row.partyId ||
      row.type !== (charge.type === 'sale_invoice' ? 'payment_in' : 'payment_out');
  });
}

export function moneyPaise(value: number | undefined) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const scaled = Math.abs(value) * 100;
  const rounded = Math.round(scaled + scaled * Number.EPSILON);
  return Number.isSafeInteger(rounded) ? Math.sign(value) * rounded : 0;
}

export function partyBalanceTotals(parties: Pick<Party, 'currentBalance' | 'balanceAvailable'>[]) {
  let receivable = 0;
  let payable = 0;
  for (const party of parties) {
    if (party.balanceAvailable === false) continue;
    const balance = moneyPaise(party.currentBalance);
    if (balance < 0) receivable -= balance;
    else payable += balance;
  }
  return { totalReceivables: receivable / 100, totalPayables: payable / 100 };
}

function ledgerTime(date: string) {
  const time = Date.parse(date);
  return Number.isFinite(time) ? time : Number.NEGATIVE_INFINITY;
}

function isCharge(row: Transaction): row is Transaction & { type: 'sale_invoice' | 'purchase_invoice' } {
  return row.type === 'sale_invoice' || row.type === 'purchase_invoice';
}

function paymentType(type: 'sale_invoice' | 'purchase_invoice') {
  return type === 'sale_invoice' ? 'payment_in' : 'payment_out';
}

export function canViewPartyBalance(type: Party['type'], scope: TransactionReadScope | null) {
  return scope === 'owner' || scope === 'both' || (type === 'customer' ? scope === 'sales' : scope === 'purchases');
}

export function buildPartyLedger(party: BalanceParty, transactions: Transaction[]) {
  return calculateLedger(party, transactions, true);
}

export function partyBalance(party: BalanceParty, transactions: Transaction[]) {
  const { openingBalance, balance } = calculateLedger(party, transactions, false);
  return { openingBalance, balance };
}

function calculateLedger(party: BalanceParty, transactions: Transaction[], details: boolean) {
  const opening = moneyPaise(Number.isFinite(party.openingBalance) ? party.openingBalance : party.currentBalance);
  const partyEntries = transactions.filter((row) => row.partyId === party.id);
  const charges = new Map(partyEntries.filter(isCharge).map((row) => [row.id, row]));
  const rows: (Omit<LedgerRow, 'runningBalance'> & { isCharge: boolean })[] = [];
  let balance = opening;
  function record(entry: typeof rows[number]) {
    if (details) rows.push(entry);
    else balance += entry.credit - entry.debit;
  }
  const linked = new Map<string, number>();
  const credits = new Map<string, number>();

  for (const row of partyEntries) {
    if ((row.type === 'sales_credit_note' || row.type === 'purchase_debit_note') && isPostedTransaction(row)) {
      const original = row.returnOfId && charges.get(row.returnOfId);
      const sale = row.type === 'sales_credit_note';
      if (!original || original.type !== (sale ? 'sale_invoice' : 'purchase_invoice') || !isPostedTransaction(original)) continue;
      const amount = Math.max(0, moneyPaise(row.grandTotal));
      if (details) credits.set(original.id, (credits.get(original.id) ?? 0) + amount);
      record({ id: row.id, number: row.number, date: row.date, type: row.type,
        debit: sale ? 0 : amount, credit: sale ? amount : 0, isCharge: false });
      continue;
    }
    if ((row.type !== 'payment_in' && row.type !== 'payment_out') || !isPostedTransaction(row)) continue;
    const charge = row.linkedInvoiceId ? charges.get(row.linkedInvoiceId) : undefined;
    const matching = charge && paymentType(charge.type) === row.type ? charge : undefined;
    if (matching && !isPostedTransaction(matching)) continue;
    const amount = Math.max(0, moneyPaise(row.grandTotal));
    if (!amount) continue;
    if (matching) linked.set(matching.id, (linked.get(matching.id) ?? 0) + amount);
    const incoming = row.type === 'payment_in';
    record({ id: row.id, number: row.number, date: row.date, type: row.type,
      debit: incoming ? 0 : amount, credit: incoming ? amount : 0, isCharge: false });
  }

  const lots: Lot[] = details && opening ? [{ date: '', amount: Math.abs(opening), side: opening < 0 ? 'sales' : 'purchases' }] : [];
  for (const charge of charges.values()) {
    if (!isPostedTransaction(charge)) continue;
    const amount = Math.max(0, moneyPaise(charge.grandTotal));
    const paid = postedPaymentPaise(charge);
    const actual = linked.get(charge.id) ?? 0;
    const missing = Math.max(0, paid - actual);
    const sale = charge.type === 'sale_invoice';
    record({ id: charge.id, number: charge.number, date: charge.date, type: charge.type,
      debit: sale ? amount : 0, credit: sale ? 0 : amount, isCharge: true });
    if (missing) record({ id: 'legacy-receipt:' + charge.id, number: charge.number + ' · Recorded payment',
      date: charge.date, type: paymentType(charge.type), debit: sale ? 0 : missing,
      credit: sale ? missing : 0, isCharge: false });
    if (!details) continue;
    const outstanding = amount - Math.max(actual, paid) - (credits.get(charge.id) ?? 0);
    if (outstanding > 0) {
      lots.push({ date: charge.date, amount: outstanding, side: sale ? 'sales' : 'purchases' });
    }
  }

  rows.sort((a, b) => ledgerTime(a.date) - ledgerTime(b.date) || Number(b.isCharge) - Number(a.isCharge) || a.id.localeCompare(b.id));
  const entries: LedgerRow[] = rows.map(({ id, type, date, number, debit, credit }) => {
    balance += credit - debit;
    return { id, type, date, number, debit: debit / 100, credit: credit / 100, runningBalance: balance / 100 };
  });
  return { openingBalance: opening / 100, balance: balance / 100, entries, lots };
}

export type PartyLedger = ReturnType<typeof buildPartyLedger>;

export function partyLedgerPeriod(ledger: PartyLedger, from: Date, until: Date) {
  let openingBalance = ledger.openingBalance;
  const entries = ledger.entries.filter((entry) => {
    const time = ledgerTime(entry.date);
    if (time < from.getTime()) openingBalance = entry.runningBalance;
    return time >= from.getTime() && time <= until.getTime();
  });
  return { openingBalance, entries, closingBalance: entries.at(-1)?.runningBalance ?? openingBalance };
}

export function partyAging(ledger: PartyLedger, now: Date) {
  const side = ledger.balance < 0 ? 'sales' : 'purchases';
  const lots = ledger.lots.filter((lot) => lot.side === side).sort((a, b) => ledgerTime(a.date) - ledgerTime(b.date));
  const outstanding = Math.abs(moneyPaise(ledger.balance));
  // After applying linked payments, unallocated credits offset the oldest remaining amounts.
  let offset = Math.max(0, lots.reduce((sum, lot) => sum + lot.amount, 0) - outstanding);
  const buckets = [0, 0, 0, 0];
  for (const lot of lots) {
    const used = Math.min(offset, lot.amount);
    offset -= used;
    const time = ledgerTime(lot.date);
    const age = Number.isFinite(time) ? Math.floor((now.getTime() - time) / 86_400_000) : 0;
    const bucket = age <= 30 ? 0 : age <= 60 ? 1 : age <= 90 ? 2 : 3;
    buckets[bucket] += lot.amount - used;
  }
  // An unallocated advance can leave a balance without a dated invoice.
  buckets[0] += outstanding - buckets.reduce((sum, amount) => sum + amount, 0);
  return { totalOutstanding: outstanding / 100, d0_30: buckets[0] / 100,
    d30_60: buckets[1] / 100, d60_90: buckets[2] / 100, d90_plus: buckets[3] / 100 };
}
