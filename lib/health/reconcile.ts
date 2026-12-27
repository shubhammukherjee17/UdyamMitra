import type { Item, Party, Transaction } from '@/types';
import { isPostedTransaction, moneyPaise, postedPaymentPaise } from '@/lib/parties/ledger';
import { invoiceLine, invoiceTotals } from '@/lib/sales/invoice';
import { invoiceBalanceDue } from '@/lib/sales/payment';
import { numberIdentity } from '@/lib/transactions/documentNumber';
import { supplierKey } from '@/lib/purchases/purchaseIndex';

type Finding = { area: string; reference: string; detail: string; href: string };
type Charge = { sale: boolean; partyId: string; total: number; paid: number; credited: number;
  tracked: boolean; reference: string; href: string };
type Entry = { source: string; partyId: string; sale: boolean; note: boolean; amount: number; reference: string };
type Movement = { itemId: string; type: string; quantity: number; invoiceId?: string };
const units = (n: number) => Math.round(n * 1_000_000);
const money = (n: number) => '₹' + (n / 100).toFixed(2);
const valid = (n: number) => Number.isFinite(n) && n >= 0 && Number.isSafeInteger(Math.round(n * 100));
function add(map: Map<string, number>, key: string, value: number) {
  const next = (map.get(key) ?? 0) + value;
  if (!Number.isSafeInteger(next)) throw new Error('Reconciliation value outside safe range');
  map.set(key, next);
}

// Consume projected pages, retaining only the keys and amounts required for joins.
export class Reconciliation {
  private issues: Finding[] = [];
  private counts: Record<string, number> = {};
  private charges = new Map<string, Charge>();
  private entries: Entry[] = [];
  private numbers = new Map<string, string>();
  private parties = new Map<string, string>();
  private balances = new Map<string, number>();
  private adjustments = new Map<string, number>();
  private linkedStock = new Map<string, Map<string, number>>();
  private expected = new Map<string, number>();
  private actual = new Map<string, number>();
  private suppliers = new Map<string, string>();
  private transactions = 0;
  private products = 0;
  private unverified = 0;
  private sales = 0;
  private purchases = 0;

  private flag(area: string, reference: string, detail: string, href = '/reports') {
    this.counts[area] = (this.counts[area] ?? 0) + 1;
    if (this.issues.length < 100) this.issues.push({ area, reference: reference.slice(0, 120), detail: detail.slice(0, 250), href });
  }

  party(row: Party) {
    this.parties.set(row.id, row.type);
    const opening = row.openingBalance ?? row.currentBalance ?? 0;
    if (!valid(Math.abs(opening))) this.flag('Parties', row.name || row.id, 'Invalid opening balance.', '/parties');
    this.balances.set(row.id, moneyPaise(opening));
  }

  movement(row: Movement, id: string) {
    if (!row.itemId || !['add', 'reduce'].includes(row.type) || !Number.isFinite(row.quantity) ||
        row.quantity < 0 || !Number.isSafeInteger(units(row.quantity))) {
      this.flag('Inventory', id, 'Invalid stock movement. Check its item, direction and quantity.', '/inventory');
      return;
    }
    const delta = units(row.quantity) * (row.type === 'add' ? 1 : -1);
    add(this.adjustments, row.itemId, delta);
    if (row.invoiceId) {
      const stock = this.linkedStock.get(row.invoiceId) ?? new Map<string, number>();
      add(stock, row.itemId, delta);
      this.linkedStock.set(row.invoiceId, stock);
    }
  }

  item(row: Item) {
    const movement = this.adjustments.get(row.id) ?? 0;
    this.adjustments.delete(row.id);
    if (row.type === 'service' && !movement) return;
    this.products++;
    const issue = (detail: string) => this.flag('Inventory', String(row.name || row.id), detail, '/inventory/' + encodeURIComponent(row.id));
    const current = units(row.currentStock ?? row.openingStock);
    if (!Number.isSafeInteger(current) || current < 0) issue('Invalid or negative stock on hand.');
    const locations = row.stockByGodown ?? [];
    if (!Array.isArray(locations) || locations.some(x => !x?.godownId || !Number.isFinite(x.quantity) || x.quantity < 0)
        || locations.reduce((n, x) => n + units(x.quantity), 0) > current) issue('Check warehouse allocations against stock on hand.');
    if (Number.isFinite(row.openingStock)) {
      const expected = units(row.openingStock) + movement;
      if (expected !== current) issue('Opening stock plus movements gives ' + expected / 1e6 + ', recorded ' + current / 1e6 + '.');
    } else this.unverified++;
  }

  transaction(row: Transaction & { stockPosting?: unknown }) {
    const invoice = row.type === 'sale_invoice' || row.type === 'purchase_invoice';
    const note = row.type === 'sales_credit_note' || row.type === 'purchase_debit_note';
    if (!invoice && !note && row.type !== 'payment_in' && row.type !== 'payment_out') return;
    this.transactions++;
    const sale = ['sale_invoice', 'sales_credit_note', 'payment_in'].includes(row.type);
    const side = sale ? 'Sales' : 'Purchases';
    const href = '/' + side.toLowerCase() + (invoice ? '/' + encodeURIComponent(row.id) : '');
    const reference = String(row.number || row.id);
    const issue = (detail: string) => this.flag(side, reference, detail, href);
    if (!Array.isArray(row.items) && invoice && row.status !== 'cancelled' && row.status !== 'draft') issue('Missing item list.');
    const posted = isPostedTransaction({ ...row, items: Array.isArray(row.items) ? row.items.filter(Boolean) : [] });
    const dated = typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(row.date) && Number.isFinite(Date.parse(row.date));
    if (invoice && (posted || row.status === 'cancelled') && dated && typeof row.number === 'string' && row.number.trim()) {
      const { key } = numberIdentity({ ...row, partyName: String(row.partyName || '') }, !sale);
      const prior = this.numbers.get(key);
      if (prior) issue('Duplicate number in the same financial year. Also used by ' + prior + '.');
      else this.numbers.set(key, row.id);
    }
    if (!posted) return;
    if (!dated || !row.number || !valid(row.grandTotal)) issue('Check document date, number and total.');
    if (row.partyId !== 'walk-in' && this.parties.get(row.partyId) !== (sale ? 'customer' : 'vendor')) {
      this.flag('Parties', reference, 'Missing or mismatched ' + (sale ? 'customer' : 'supplier') + ' record.', href);
    }
    const total = moneyPaise(row.grandTotal);
    if (invoice || note) {
      const sign = invoice ? 1 : -1;
      add(this.expected, side + ' ' + String(row.date).slice(0, 7), sign * total);
      if (sale) this.sales += sign * total;
      else {
        this.purchases += sign * total;
        add(this.expected, 'Purchases tax', sign * moneyPaise(row.taxAmountTotal));
      }
    }
    if (!invoice) {
      const source = (note ? row.returnOfId : row.linkedInvoiceId) || '';
      if (!note && row.amountPaid !== undefined && moneyPaise(row.amountPaid) !== total) issue('Payment amount differs from receipt total.');
      if (source || note || row.paymentSource) this.entries.push({ source, sale, partyId: row.partyId, note, amount: total, reference });
      else add(this.balances, row.partyId, sale ? total : -total);
      return;
    }
    const tracked = row.stockPosting != null;
    if (tracked || row.items?.length) {
      try {
        if (!row.items.length) throw new Error();
        const lines = row.items.map(invoiceLine);
        const sums = invoiceTotals(lines);
        if (sums.totalCents !== total || moneyPaise(sums.taxAmountTotal) !== moneyPaise(row.taxAmountTotal)
          || moneyPaise(sums.subTotal) !== moneyPaise(row.subTotal) || moneyPaise(sums.discountTotal) !== moneyPaise(row.discountTotal)
          || lines.some((line, i) => line.net + line.tax !== moneyPaise(row.items[i].totalAmount)
            || line.net !== moneyPaise(row.items[i].netAmount) || line.tax !== moneyPaise(row.items[i].taxAmount))) {
          issue('Line amounts, discounts or tax do not reconcile. Recalculated total ' + money(sums.totalCents) + ', recorded ' + money(total) + '.');
        }
      } catch { issue('Invalid or missing invoice lines. Check rates, discounts and quantities.'); }
    } else this.unverified++;
    if (tracked && Array.isArray(row.items)) {
      const stock = this.linkedStock.get(row.id) ?? new Map<string, number>();
      const remaining = new Map<string, number>();
      for (const [i, line] of row.items.entries()) {
        const returned = row.returnedUnits?.[i] ?? 0;
        if (!line || !Number.isSafeInteger(units(line.quantity)) || !Number.isSafeInteger(returned)
          || returned < 0 || returned > units(line.quantity)) {
          issue('Invalid original or returned quantity.');
          continue;
        }
        if (Object.hasOwn(row.stockPosting as object, line.itemId)) add(remaining, line.itemId, units(line.quantity) - returned);
      }
      for (const id of new Set([...stock.keys(), ...remaining.keys()])) {
        if ((stock.get(id) ?? 0) !== (sale ? -1 : 1) * (remaining.get(id) ?? 0)) {
          this.flag('Inventory', reference, 'Stock movements for ' + id + ' disagree with invoiced quantities less returns.', href);
        }
      }
    }
    this.linkedStock.delete(row.id);
    const due = invoiceBalanceDue(row);
    const paid = postedPaymentPaise(row);
    const credited = moneyPaise(row.returnedTotal);
    if (due === null || paid > total || (row.status === 'paid' && due > 0) ||
      (row.status === 'unpaid' && paid > 0) || (row.status === 'partially_paid' && !paid)) issue('Payment status or amount is inconsistent with the balance.');
    this.charges.set(row.id, { sale, total, paid, credited, tracked, partyId: row.partyId, reference, href });
    add(this.expected, side + ' due', moneyPaise(due ?? 0));
    if (sale) add(this.expected, 'Sales received', paid);
    else {
      const key = 'Supplier ' + supplierKey(row.partyId, String(row.partyName || 'Walk-in Vendor'));
      this.suppliers.set(key, String(row.partyName || 'Walk-in Vendor'));
      add(this.expected, key, moneyPaise(due ?? 0));
    }
  }

  summary(key: string, value: number) {
    if (!Number.isSafeInteger(value)) this.flag('Reports', key, 'Invalid saved summary amount.');
    else add(this.actual, key, value);
  }

  finish(salesReady: boolean, purchasesReady: boolean) {
    const payments = new Map<string, number>(), returns = new Map<string, number>();
    for (const entry of this.entries) {
      const source = this.charges.get(entry.source);
      if (!source || source.sale !== entry.sale || source.partyId !== entry.partyId) {
        this.flag(entry.note ? 'Returns' : 'Payments', entry.reference, 'No matching posted document for this party and direction.');
      } else add(entry.note ? returns : payments, entry.source, entry.amount);
    }
    for (const [id, row] of this.charges) {
      const paid = payments.get(id) ?? 0, credited = returns.get(id) ?? 0;
      if (paid !== row.paid) {
        if (row.tracked || paid > row.paid) this.flag('Payments', row.reference, 'Linked payments ' + money(paid) + ', recorded ' + money(row.paid) + '.', row.href);
        else this.unverified++;
      }
      if (credited !== row.credited) this.flag('Returns', row.reference, 'Linked returns ' + money(credited) + ', recorded ' + money(row.credited) + '.', row.href);
      add(this.balances, row.partyId, (row.sale ? -1 : 1) * (row.total - Math.max(paid, row.paid) - credited));
    }
    let receivable = 0, payable = 0;
    for (const [id, value] of this.balances) {
      if (!this.parties.has(id)) continue;
      if (value < 0) receivable -= value;
      else payable += value;
    }
    for (const id of this.adjustments.keys()) this.flag('Inventory', id, 'Stock movements refer to a missing item.', '/inventory');
    for (const id of this.linkedStock.keys()) this.flag('Inventory', id, 'Stock movements refer to a missing or inactive invoice.', '/inventory');
    for (const key of new Set([...this.expected.keys(), ...this.actual.keys()])) {
      if (!(key.startsWith('Sales ') ? salesReady : purchasesReady)) continue;
      const wanted = this.expected.get(key) ?? 0, saved = this.actual.get(key) ?? 0;
      if (wanted !== saved) this.flag('Reports', this.suppliers.get(key) ?? key,
        'Recalculated ' + money(wanted) + ', saved ' + money(saved) + '. Review the ledger and summary.');
    }
    return { transactions: this.transactions, products: this.products, parties: this.parties.size,
      sales: this.sales, purchases: this.purchases, receivable, payable, salesReady, purchasesReady,
      unverified: this.unverified, counts: this.counts, issues: this.issues,
      total: Object.values(this.counts).reduce((sum, n) => sum + n, 0) };
  }
}
export type HealthReport = ReturnType<Reconciliation['finish']>;
