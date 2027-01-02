import type { ReportCell, ReportColumn, ReportSnapshot, ReportTableData, Transaction } from '@/types';
import { documentRevenue, recordedPaise, moneyPaise } from '@/lib/parties/ledger';
import { postingDay, cashDay } from '@/lib/transactions/cashFlow';
import type { buildFinancialReports, ReportFilters, ReportInputs } from '@/lib/reports/financial';
import { isReturnNote } from '@/lib/transactions/returns';

export type ReportTab = Exclude<ReportSnapshot['type'], 'outstanding' | 'sales_item' | 'sales_party'>;
const formatMoney = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function reportCellText(value: ReportCell, column: ReportColumn, currency = '₹') {
  if (value === null) return 'Unavailable';
  if (typeof value !== 'number') return value;
  if (column.format === 'money') return currency + formatMoney.format(value);
  return column.format === 'percent' ? `${value}%` : String(value);
}

export function reportExportRows(table: ReportTableData) {
  return table.rows.map(row => Object.fromEntries(table.columns.map(({ label }, index) => [label, row[index] ?? 'Unavailable'])));
}

export function createReportDataset(
  tab: ReportTab, model: ReturnType<typeof buildFinancialReports>, filters: ReportFilters, today: string,
  availability: ReportInputs['availability'], names: { party?: string; item?: string },
): ReportTableData {
  const period = `${filters.start} to ${filters.end}`;
  const party = filters.partyId === 'all' ? 'All parties' : names.party ?? 'Selected party';
  const item = filters.itemId === 'all' ? 'All items' : names.item ?? 'Selected item';
  const periodScope = `${period} | ${party} | ${item}`;
  const scopeAging = `As of ${filters.end} | ${party}`;
  const stockScope = `Current stock | ${item}`;
  const { pnl, balance, cash } = model;
  const money = (label: string): ReportColumn => ({ label, format: 'money' });
  const number = (label: string): ReportColumn => ({ label, format: 'number' });
  const text = (label: string): ReportColumn => ({ label });
  const table = (title: string, scope: string, columns: ReportColumn[], rows: ReportCell[][], available = true): ReportTableData => ({
    title, scope, columns, rows: available ? rows : [], ...(!available ? { notice: 'The data required for this report is unavailable.' } : {}),
  });
  const metrics = (title: string, scope: string, rows: ReportCell[][]) => table(title, scope, [text('Metric'), money('Amount')], rows);
  const completeProfit = availability.sales && availability.expenses;
  const completeBalance = availability.banking && availability.inventory && availability.sales && availability.purchases &&
    availability.parties;

  switch (tab) {
    case 'pnl':
      return metrics('Profit & Loss Statement', periodScope + ' | Revenue excludes GST' +
        (availability.sales && (model.quality.review || model.salesTotals.conflicts) ? ' | Provisional profit — check costs and invoice totals' : '') +
        (completeProfit && model.quality.invalid ? ' | Invalid amounts — review entries' : '') +
        (completeProfit && model.quality.priorReview ? ' | Prior profit provisional' : ''), [
        ['Total Sales Revenue', availability.sales ? pnl.revenue : null],
        ['Cost of Goods Sold (COGS)', availability.sales ? pnl.cogs : null],
        ['Gross Profit', availability.sales ? pnl.gross : null],
        ['Operating Expenses', availability.expenses ? pnl.operating : null],
        ['Inventory Loss', availability.expenses ? pnl.losses : null],
        ['Net Profit', completeProfit ? pnl.net : null],
        ['Previous Period Net Profit', completeProfit ? model.priorProfit : null],
      ]);
    case 'balance_sheet':
      return metrics('Balance Sheet', `Current balances | ${today}`, [
        ['Bank & Cash Accounts', availability.banking ? balance.bank : null],
        ['Inventory Stock Valuation', availability.inventory ? balance.inventory : null],
        ['Accounts Receivable', availability.sales && availability.parties ? balance.receivable : null],
        ['Total Assets', availability.banking && availability.inventory && availability.sales && availability.parties ? balance.assets : null],
        ['Accounts Payable', availability.purchases && availability.parties ? balance.payable : null],
        ['Tracked Net GST (estimate)', availability.sales && availability.purchases ? balance.gst : null],
        ['Total Liabilities', availability.sales && availability.purchases && availability.parties ? balance.liabilities : null],
        ['Owner Equity', completeBalance ? balance.equity : null],
        ['Total Liabilities & Equity', completeBalance ? balance.assets : null],
      ]);
    case 'cash_flow':
      return metrics('Cash Flow Statement', periodScope, [
        ['Total Inflows', cash.inflows], ['Total Outflows', cash.outflows], ['Net Operating Cash Flow', cash.net],
      ]);
    case 'gst':
      return metrics('GST Summary', periodScope, [
        ['Outward Taxable Value', availability.sales ? model.taxableSales : null], ['Output GST', availability.sales ? model.outputGST : null],
        ['Inward Taxable Value', availability.purchases ? model.taxablePurchases : null], ['Input GST', availability.purchases ? model.inputGST : null],
      ]);
    case 'sales_register':
    case 'purchase_register': {
      const sales = tab === 'sales_register';
      const rows = (sales ? model.sales : model.purchases).map(row => {
        const sign = isReturnNote(row) ? -1 : 1;
        const amount = (n: number | null) => n === null ? null : sign * n / 100;
        return [cashDay(row.date), row.number, row.partyName, amount(documentRevenue(row)),
          amount(recordedPaise(row.taxAmountTotal)), amount(recordedPaise(row.grandTotal))];
      });
      return table(sales ? 'Sales Register' : 'Purchase Register', periodScope,
        [text('Date'), text('Bill No'), text('Party Name'), money('Taxable Value'), money('Tax Amount'), money('Grand Total')],
        rows, sales ? availability.sales : availability.purchases);
    }
    case 'party_ledger': {
      const ledger = model.ledger;
      const rows: ReportCell[][] = ledger ? [
        [filters.start, 'Opening balance', '', '', '', ledger.openingBalance],
        ...ledger.entries.map(row => [cashDay(row.date, true), row.type.replaceAll('_', ' '), row.number, row.debit, row.credit, row.runningBalance]),
        [filters.end, 'Closing balance', '', '', '', ledger.closingBalance],
      ] : [];
      return table('Party Ledger Statement', `${period} | ${model.selectedParty?.name ?? party}`,
        [text('Date'), text('Type'), text('Reference'), money('Debit'), money('Credit'), money('Balance')], rows, Boolean(ledger));
    }
    case 'receivables_aging':
    case 'payables_aging': {
      const receivables = tab === 'receivables_aging';
      const rows = model.aging.filter(row => receivables ? row.balance < 0 : row.balance > 0)
        .map(row => [row.party.name, row.totalOutstanding, row.d0_30, row.d30_60, row.d60_90, row.d90_plus]);
      return table(receivables ? 'Receivables Aging Analysis' : 'Payables Aging Analysis', scopeAging,
        [text('Party'), money('Outstanding'), money('0-30 Days'), money('31-60 Days'), money('61-90 Days'), money('Over 90 Days')],
        rows, availability.parties && (receivables ? availability.sales : availability.purchases));
    }
    case 'day_book': {
      const tx = model.tx.filter(row => isReturnNote(row) || ['sale_invoice', 'purchase_invoice', 'payment_in', 'payment_out'].includes(row.type)).map(row => [
        postingDay(row), row.type.replaceAll('_', ' '), row.number, row.partyName,
        isReturnNote(row) ? -row.grandTotal : row.grandTotal,
      ]);
      const costs = model.costs.map(row => [cashDay(row.date), 'expense', row.categoryName, row.notes || '', row.amount]);
      const rows = [...tx, ...costs].sort((a, b) => String(b[0]).localeCompare(String(a[0])));
      return table('Day Book', periodScope, [text('Date'), text('Type'), text('Reference'), text('Party / Notes'), money('Amount')], rows,
        availability.sales || availability.purchases || availability.expenses);
    }
    case 'expense_category': {
      const categories = new Map<string, number>();
      for (const row of model.costs) {
        const name = row.categoryName || 'Uncategorized';
        categories.set(name, (categories.get(name) ?? 0) + moneyPaise(row.amount));
      }
      const total = [...categories.values()].reduce((sum, value) => sum + value, 0);
      return table('Expense Category Breakdown', periodScope,
        [text('Category'), money('Amount'), { label: 'Share of expenses', format: 'percent' }],
        [...categories].sort((a, b) => b[1] - a[1]).map(([name, paise]) =>
          [name, paise / 100, total ? Math.round(paise / total * 1000) / 10 : 0]), availability.expenses);
    }
    case 'tax_summary': {
      const rates = new Map<number, number[]>();
      const accumulate = (invoices: Transaction[], offset: number) => {
        for (const invoice of invoices) {
          const sign = isReturnNote(invoice) ? -1 : 1;
          for (const line of invoice.items ?? []) {
            const rate = line.taxRate ?? 0;
            const totals = rates.get(rate) ?? [0, 0, 0, 0];
            totals[offset] += sign * moneyPaise(line.netAmount);
            totals[offset + 1] += sign * moneyPaise(line.taxAmount);
            rates.set(rate, totals);
          }
        }
      };
      accumulate(model.sales, 0);
      accumulate(model.purchases, 2);
      return table('GST Rate-wise Tax Summary', periodScope,
        [{ label: 'GST Rate', format: 'percent' }, money('Output Taxable Value'), money('Output GST'), money('Input Taxable Value'), money('Input GST')],
        [...rates].sort((a, b) => a[0] - b[0]).map(([rate, totals]) => [rate, ...totals.map((value, index) =>
          (index < 2 ? availability.sales : availability.purchases) ? value / 100 : null)]), availability.sales || availability.purchases);
    }
    case 'stock':
      return table('Stock Valuation Summary', stockScope,
        [text('Item Name'), number('In Stock Qty'), text('Unit'), money('Purchase Price'), money('Stock Valuation')],
        [...model.itemStock.map(row => [row.name, row.currentStock, row.unit, row.purchasePrice, row.value]),
          ['Total Value', '', '', '', model.stockValue]], availability.inventory);
    case 'dead_stock':
      return table('Dead Stock Report', stockScope,
        [text('Product Name'), number('Stock Qty'), text('Unit'), text('Last Sale'), money('Idle Value')],
        model.deadStock.map(row => [row.name, row.currentStock, row.unit, row.lastSale || 'No posted sales', row.value]),
        availability.inventory && availability.sales);
  }
}
