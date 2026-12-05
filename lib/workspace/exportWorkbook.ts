import { utils, write } from 'xlsx';
import type { DocumentReference, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { buildFinancialReports } from '@/lib/reports/financial';
import { createReportDataset, type ReportTab } from '@/lib/reports/datasets';
import { readAccount } from '@/lib/banking/accounts';
import { cashMovements } from '@/lib/transactions/cashFlow';
import { addCalendarDays, scheduleDay } from '@/lib/recurring/schedule';
import { shiftMonth } from '@/lib/workspace/exportModel';
import { SaleError } from '@/lib/sales/server';
import type { Expense, Item, Party, Transaction } from '@/types';

const tabs: [ReportTab, string][] = [
  ['pnl', 'Profit and Loss'], ['cash_flow', 'Cash Flow'], ['sales_register', 'Sales Register'],
  ['purchase_register', 'Purchase Register'], ['gst', 'GST Summary'], ['day_book', 'Day Book'],
  ['expense_category', 'Expenses by Category'], ['receivables_aging', 'Receivables Aging'], ['payables_aging', 'Payables Aging'],
];
const rowLimit = 8_000;
const workbookLimit = 800 * 1024;

export async function buildAccountantWorkbook(business: DocumentReference, period: string, timeZone: string) {
  const [ledger, costs, inventory, contacts, banking] = await business.firestore.runTransaction(async tx => {
    const read = (name: string) => tx.get(business.collection(name).limit(rowLimit + 1));
    return Promise.all(['transactions', 'expenses', 'items', 'parties', 'bank_accounts'].map(read));
  }, { readOnly: true });
  if ([ledger, costs, inventory, contacts, banking].some(query => query.size > rowLimit)) {
    throw new SaleError(413, 'The workspace exceeds the record limit for scheduled workbooks.');
  }
  const rows = <T>(docs: QueryDocumentSnapshot[]) => docs.map(doc => ({ ...doc.data(), id: doc.id }) as T);
  const transactions = rows<Transaction>(ledger.docs).map(row => {
    const timestamp = row.paymentSource === 'collection' && row.date?.includes('T') ? Date.parse(row.date) : NaN;
    // The report model receives the workspace-local calendar date for timestamped collections.
    return Number.isFinite(timestamp) ? { ...row, date: scheduleDay(timestamp, timeZone) } : row;
  });
  const expenses = rows<Expense>(costs.docs);
  const availability = { sales: true, purchases: true, expenses: true, banking: true, inventory: true, parties: true };
  const end = addCalendarDays(`${shiftMonth(period, 1)}-01`, -1);
  const filters = { start: `${period}-01`, end, partyId: 'all', itemId: 'all' };
  const model = buildFinancialReports({
    transactions, expenses, items: rows<Item>(inventory.docs), parties: rows<Party>(contacts.docs),
    accounts: banking.docs.map(doc => readAccount(doc.id, doc.data())), movements: cashMovements(transactions, expenses), availability,
  }, filters, end, '');
  const workbook = utils.book_new();
  for (const [tab, title] of tabs) {
    const table = createReportDataset(tab, model, filters, end, availability, {});
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([
      [table.title], [table.scope], table.columns.map(column => column.label), ...table.rows,
    ]), title);
  }
  const bytes: Buffer = write(workbook, { type: 'buffer', bookType: 'xlsx', compression: true });
  if (bytes.length > workbookLimit) throw new SaleError(413, 'The generated workbook exceeds the 800 KiB download limit.');
  return bytes;
}
