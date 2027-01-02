import { differenceInCalendarDays, endOfDay, format, parseISO, subDays } from 'date-fns';
import type { Expense, Item, Party, Transaction } from '@/types';
import type { BankAccount } from '@/lib/banking/accounts';
import { accumulator, metrics, postExpense, postSale } from '@/lib/reports/performance';
import { documentRevenue, recordedPaise, buildPartyLedger, excludeVoidedPayments, isPostedTransaction, moneyPaise, partyAging, partyBalance, partyLedgerPeriod, postedPaymentPaise } from '@/lib/parties/ledger';
import { postingDay, cashDay, cashTotals, visibleCashTotals } from '@/lib/transactions/cashFlow';
import { isReturnNote } from '@/lib/transactions/returns';

export type ReportFilters = { start: string; end: string; partyId: string; itemId: string };
export type ReportInputs = {
  transactions: Transaction[];
  expenses: Expense[];
  items: Item[];
  parties: Party[];
  accounts: BankAccount[];
  movements: Parameters<typeof cashTotals>[0];
  availability: { sales: boolean; purchases: boolean; expenses: boolean; inventory: boolean; banking: boolean; parties: boolean };
};

const sumMoney = <T,>(rows: T[], amount: (row: T) => number) => rows.reduce((sum, row) => sum + moneyPaise(amount(row)), 0) / 100;
const decimalMoney = (amount: number) => moneyPaise(amount) / 100;
const inRange = (day: string, { start, end }: Pick<ReportFilters, 'start' | 'end'>) => Boolean(day && day >= start && day <= end);
const isSale = (row: Transaction) => row.type === 'sale_invoice' || row.type === 'sales_credit_note';
const isPurchase = (row: Transaction) => row.type === 'purchase_invoice' || row.type === 'purchase_debit_note';
const noteSign = (row: Transaction) => isReturnNote(row) ? -1 : 1;

function ledgerEntriesThrough(transactions: Transaction[], end: string) {
  const invoices = new Map(transactions.filter(row => row.type === 'sale_invoice' || row.type === 'purchase_invoice')
    .map(row => [row.id, row]));
  const futurePayments = new Map<string, number>();
  const included: Transaction[] = [];
  for (const row of transactions) {
    const day = postingDay(row);
    if (!day || !isPostedTransaction(row)) continue;
    if (day <= end) {
      included.push({ ...row, date: parseISO(day).toISOString() });
      continue;
    }
    const invoice = row.linkedInvoiceId ? invoices.get(row.linkedInvoiceId) : undefined;
    if (invoice?.partyId !== row.partyId || !invoice ||
      (invoice.type === 'sale_invoice' ? row.type !== 'payment_in' : row.type !== 'payment_out')) continue;
    futurePayments.set(invoice.id, (futurePayments.get(invoice.id) ?? 0) + Math.max(0, moneyPaise(row.grandTotal)));
  }
  const byParty = new Map<string, Transaction[]>();
  for (const row of included) {
    const future = futurePayments.get(row.id) ?? 0;
    const group = byParty.get(row.partyId) ?? [];
    // A stored paid total can include receipts dated after the report closes.
    group.push(future > 0 ? { ...row, amountPaid: Math.max(0, postedPaymentPaise(row) - future) / 100 } : row);
    byParty.set(row.partyId, group);
  }
  return byParty;
}

export function selectPeriodEntries(transactions: Transaction[], expenses: Expense[], filters: ReportFilters) {
  const posted = transactions.filter(isPostedTransaction);
  const byId = new Map(posted.map(row => [row.id, row]));
  const matchParty = (id?: string) => filters.partyId === 'all' || id === filters.partyId;
  const tx = posted.filter(row => inRange(postingDay(row), filters) &&
    matchParty(row.partyId) && (filters.itemId === 'all' ||
      ((row.linkedInvoiceId && byId.get(row.linkedInvoiceId)?.items) || row.items || []).some(line => line.itemId === filters.itemId)));
  const costs = expenses.filter(row => inRange(cashDay(row.date), filters) && matchParty(row.partyId) &&
    (filters.itemId === 'all' || row.lostItemId === filters.itemId));
  const invoices = tx.filter(row => isSale(row) || isPurchase(row)).map(row => {
    if (filters.itemId === 'all') return row;
    const items = (row.items ?? []).filter(line => line.itemId === filters.itemId);
    const discountTotal = sumMoney(items, line => line.discount);
    return {
      ...row, items, discountTotal,
      subTotal: decimalMoney(sumMoney(items, line => line.netAmount) + discountTotal),
      taxAmountTotal: sumMoney(items, line => line.taxAmount),
      grandTotal: sumMoney(items, line => line.totalAmount),
    };
  });
  return { tx, costs, sales: invoices.filter(isSale), purchases: invoices.filter(isPurchase) };
}

function profitAndLoss(entries: ReturnType<typeof selectPeriodEntries>) {
  const book = accumulator();
  try {
    for (const row of entries.sales) postSale(book, row, 'current', 'totals');
    for (const row of entries.costs) postExpense(book, row, 'current', 'totals');
    const f = metrics(book.current);
    return { review: f.review, invalid: false, pnl: {
      revenue: f.revenue / 100, cogs: f.cost / 100, gross: f.gross / 100,
      operating: f.operating / 100, losses: f.loss / 100, net: f.net / 100,
    } };
  } catch {
    // Other reports can still be inspected. Never publish a partial profit total.
    return { review: 0, invalid: true, pnl: {
      revenue: null, cogs: null, gross: null, operating: null, losses: null, net: null,
    } };
  }
}

function registerTotals(rows: Transaction[]) {
  let base = 0, tax = 0, invoiced = 0, conflicts = 0;
  for (const row of rows) {
    const value = documentRevenue(row), gst = recordedPaise(row.taxAmountTotal), total = recordedPaise(row.grandTotal);
    if (value === null || gst === null || total === null || value + gst !== total) conflicts++;
    const sign = noteSign(row);
    base += sign * (value ?? NaN);
    tax += sign * (gst ?? NaN);
    invoiced += sign * (total ?? NaN);
  }
  const rupees = (n: number) => Number.isSafeInteger(n) ? n / 100 : null;
  return { base: rupees(base), tax: rupees(tax), invoiced: rupees(invoiced), conflicts };
}

export function buildFinancialReports(input: ReportInputs, filters: ReportFilters, today: string, selectedPartyId: string) {
  const { expenses, items, parties, accounts, movements, availability } = input;
  const transactions = excludeVoidedPayments(input.transactions);
  const period = selectPeriodEntries(transactions, expenses, filters);
  const start = parseISO(filters.start);
  const span = Math.max(1, differenceInCalendarDays(parseISO(filters.end), start) + 1);
  const previous = selectPeriodEntries(transactions, expenses, {
    ...filters, start: format(subDays(start, span), 'yyyy-MM-dd'), end: format(subDays(start, 1), 'yyyy-MM-dd'),
  });
  const { pnl, review, invalid } = profitAndLoss(period);
  const prior = profitAndLoss(previous);
  const priorProfit = prior.pnl.net;
  const salesTotals = registerTotals(period.sales), purchaseTotals = registerTotals(period.purchases);
  const todayEntries = transactions.filter(row => {
    const day = postingDay(row);
    return day && day <= today;
  });
  const reportParty = filters.partyId === 'all' ? selectedPartyId : filters.partyId;
  const partiesInScope = parties.filter(row => row.balanceAvailable !== false);
  const byParty = ledgerEntriesThrough(transactions, today);
  // Balance sheet totals do not need chronological entries or aging lots.
  const currentLedgers = partiesInScope.map(row => partyBalance(row, byParty.get(row.id) ?? []));
  const stock = items.filter(row => row.type === 'product').map(row => ({
    ...row, currentStock: row.currentStock ?? row.openingStock ?? 0,
    value: decimalMoney((row.currentStock ?? row.openingStock ?? 0) * row.purchasePrice),
  }));
  const inventory = sumMoney(stock, row => row.value);
  const bank = sumMoney(accounts, row => row.currentBalance);
  const receivable = sumMoney(currentLedgers, row => Math.max(0, -row.balance));
  const payable = sumMoney(currentLedgers, row => Math.max(0, row.balance));
  const netTax = (sales: Transaction[], purchases: Transaction[]) =>
    Math.max(0, decimalMoney(sumMoney(sales, row => noteSign(row) * row.taxAmountTotal) -
      sumMoney(purchases, row => noteSign(row) * row.taxAmountTotal)));
  const currentPosted = todayEntries.filter(isPostedTransaction);
  const gst = netTax(currentPosted.filter(isSale), currentPosted.filter(isPurchase));
  const assets = decimalMoney(bank + inventory + receivable);
  const liabilities = decimalMoney(payable + gst);
  const equity = decimalMoney(assets - liabilities);

  const asOf = endOfDay(parseISO(filters.end));
  const periodByParty = filters.end === today ? byParty : ledgerEntriesThrough(transactions, filters.end);
  const selectedParty = partiesInScope.find(party => party.id === reportParty);
  const selectedLedger = selectedParty ? buildPartyLedger(selectedParty, periodByParty.get(reportParty) ?? []) : null;
  const aging = partiesInScope.flatMap(party => {
    if (filters.partyId !== 'all' && party.id !== filters.partyId) return [];
    const ledger = party.id === reportParty && selectedLedger ? selectedLedger :
      buildPartyLedger(party, periodByParty.get(party.id) ?? []);
    return ledger.balance ? [{ party, balance: ledger.balance, ...partyAging(ledger, asOf) }] : [];
  }).sort((a, b) => b.totalOutstanding - a.totalOutstanding);
  const ledger = selectedLedger ? partyLedgerPeriod(selectedLedger, start, asOf) : null;

  const itemStock = stock.filter(row => filters.itemId === 'all' || row.id === filters.itemId);
  const lastSold = new Map<string, string>();
  for (const row of currentPosted) {
    if (row.type !== 'sale_invoice') continue;
    const day = cashDay(row.date);
    for (const line of row.items ?? []) {
      if (day > (lastSold.get(line.itemId) ?? '')) lastSold.set(line.itemId, day);
    }
  }
  const deadStock = itemStock.filter(row => {
    const date = lastSold.get(row.id);
    return row.currentStock > 0 && (!date || differenceInCalendarDays(parseISO(today), parseISO(date)) > 30);
  }).map(row => ({ ...row, lastSale: lastSold.get(row.id) ?? '' })).sort((a, b) => b.value - a.value);
  const cash = visibleCashTotals(cashTotals(movements, filters), {
    inflows: availability.sales, outflows: availability.purchases && availability.expenses,
  });

  return {
    ...period, pnl, priorProfit, cash, selectedParty, ledger, aging, itemStock, deadStock,
    balance: { bank, inventory, receivable, payable, gst, assets, liabilities, equity },
    salesTotals, purchaseTotals, quality: { review, invalid, priorReview: prior.review, priorInvalid: prior.invalid },
    outputGST: salesTotals.tax, inputGST: purchaseTotals.tax,
    taxableSales: salesTotals.base, taxablePurchases: purchaseTotals.base,
    stockValue: sumMoney(itemStock, row => row.value),
  };
}
