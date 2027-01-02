'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowUpRight, RefreshCw, Plus, ShoppingBag, ReceiptText } from 'lucide-react';
import { format, subDays, subMonths } from 'date-fns';
import { useAuth } from '@/hooks/useAuth';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useBankStore } from '@/store/useBankStore';
import { useExpenseStore } from '@/store/useExpenseStore';
import { usePartyBalances } from '@/hooks/usePartyBalances';
import { useOperationalCashFlow } from '@/hooks/useOperationalCashFlow';
import { manualAccountTotals } from '@/lib/banking/accounts';
import { excludeVoidedPayments, isPostedTransaction, moneyPaise, partyBalanceTotals } from '@/lib/parties/ledger';
import { cashTotals, dailyCashTotals, visibleCashTotals } from '@/lib/transactions/cashFlow';
import { categories, dailyReview, transactionLink, type Category } from '@/lib/workspace/daily';
import { topFive } from '@/lib/workspace/ranking';
import { ChatAssistant } from '@/components/ai/ChatAssistant';
import { action, panel, rupees, ClosingCheck, Decisions, ReviewDialog } from '@/components/dashboard/DayReview';

const DailyBriefing = dynamic(() => import('@/components/dashboard/DailyBriefing'));
const BusinessHealth = dynamic(() => import('@/components/dashboard/BusinessHealth'));

const label = 'text-xs font-medium text-zinc-400';
const title = 'text-lg font-semibold tracking-tight text-white';
const documentTypes = {
  sale_invoice: 'Sale', purchase_invoice: 'Bill', payment_in: 'Receipt', payment_out: 'Payment',
  estimate: 'Quotation', purchase_order: 'Order', sales_credit_note: 'Credit note', purchase_debit_note: 'Debit note',
};
const currentDay = () => format(new Date(), 'yyyy-MM-dd');

export default function DashboardPage() {
  const { businessId, business, checkPermission, isOwner, isClinic } = useAuth();
  const { transactions: records, access, transactionsReady, isLoading } = useTransactionStore();
  const { dataReady, businessId: stockBusiness, items, isLoading: masterLoading } = useMasterDataStore();
  const { accounts, businessId: bankBusiness, accountsReady, isLoading: bankLoading } = useBankStore();
  const { expenses, businessId: expenseBusiness, expensesReady, isLoading: expenseLoading } = useExpenseStore();
  const { movements, visibility } = useOperationalCashFlow();
  const { parties, salesAvailable, purchasesAvailable } = usePartyBalances();
  const [day, setDay] = useState(currentDay);
  const [revision, setRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [review, setReview] = useState<{ key: Category; offset: number }>();
  const [timeframe, setTimeframe] = useState('this_month');
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const update = () => setDay(currentDay());
    const timer = window.setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, []);

  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    setDay(currentDay());
    setRevision(value => value + 1);
    try {
      await Promise.all([
        useTransactionStore.getState().fetchTransactions(), useMasterDataStore.getState().fetchData(),
        useExpenseStore.getState().fetchData(), useBankStore.getState().fetchAccounts(),
      ]);
    } finally { setRefreshing(false); }
  }

  const ready = transactionsReady && access?.businessId === businessId && !isLoading;
  const sales = ready && visibility.inflows;
  const purchases = ready && visibility.purchases;
  const costs = checkPermission('expenses') && expensesReady && !expenseLoading;
  const stock = checkPermission('inventory') && dataReady && !masterLoading;
  const partyReady = checkPermission('parties') && dataReady && !masterLoading && ready;
  const bank = checkPermission('banking') && accountsReady && !bankLoading;
  const reports = checkPermission('reports');
  const loading = refreshing || isLoading || expenseLoading || masterLoading || bankLoading;
  const groups = useMemo(() => dailyReview(day, records, movements, items, expenses, review?.key, review?.offset),
    [day, records, movements, items, expenses, review]);
  const available: Record<Category, boolean> = {
    sales, receipts: sales, expenses: costs, payments: purchases, customers: sales, suppliers: purchases,
    overdue: sales, today: sales, stock,
  };
  const net = sales && purchases && costs && visibility.outflows &&
    !groups.receipts.incomplete && !groups.payments.incomplete && !groups.expenses.incomplete
    ? groups.receipts.paise - groups.payments.paise - groups.expenses.paise : null;
  const missing = ((checkPermission('sales') || checkPermission('purchases')) && !ready) ||
    (checkPermission('expenses') && !costs) || (checkPermission('inventory') && !stock) ||
    (checkPermission('banking') && !bank) || (checkPermission('parties') && !dataReady);
  const first = useMemo(() => !records.some(row => row.type === 'sale_invoice' && isPostedTransaction(row)), [records]);
  const amounts = useMemo(() => partyBalanceTotals(parties), [parties]);
  const manual = useMemo(() => manualAccountTotals(accounts).total, [accounts]);
  const open = (key: Category) => setReview({ key, offset: 0 });
  const money = (key: Category) => groups[key].incomplete ? 'Check entries' : rupees(groups[key].paise);
  const { recent, top } = useMemo(() => {
    const rows = excludeVoidedPayments(records).filter(isPostedTransaction);
    const totals = new Map<string, { name: string; volume: number }>();
    for (const row of rows) {
      const returned = row.type === 'sales_credit_note' || row.type === 'purchase_debit_note';
      if (!row.partyName || (!returned && row.type !== 'sale_invoice' && row.type !== 'purchase_invoice')) continue;
      const key = row.partyId && row.partyId !== 'walk-in' ? row.partyId : 'name:' + row.partyName;
      const entry = totals.get(key) ?? { name: row.partyName, volume: 0 };
      entry.volume += (returned ? -1 : 1) * moneyPaise(row.grandTotal);
      totals.set(key, entry);
    }
    return { recent: topFive(rows, row => Date.parse(row.date)),
      top: topFive(totals.values(), row => row.volume).filter(row => row.volume > 0) };
  }, [records]);

  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => subMonths(new Date(day + 'T12:00:00'), i)), [day]);
  const month = timeframe === 'all_time' ? null : months[timeframe === 'this_month' ? 0 : offset];
  const period = useMemo(() => {
    const key = month && format(month, 'yyyy-MM');
    return visibleCashTotals(cashTotals(movements, key ? { start: key + '-01', end: key + '-31' } : {}), visibility);
  }, [month, movements, visibility]);
  const week = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => subDays(months[0], 6 - i));
    const values = dailyCashTotals(movements, days.map(d => format(d, 'yyyy-MM-dd')));
    return days.map((d, i) => ({ day: format(d, 'd MMM'), ...visibleCashTotals(values[i], visibility) }));
  }, [months, movements, visibility]);
  const peak = Math.max(1, ...week.flatMap(d => [d.inflows ?? 0, d.outflows ?? 0]));
  const flow = (amount: number | null) => amount === null || !ready || expenseLoading ? '—' : rupees(moneyPaise(amount));
  const showDay = checkPermission('sales') || checkPermission('purchases') || checkPermission('expenses');
  return (
    <div className="mx-auto max-w-[1400px] space-y-5 pb-12 text-zinc-200 [overflow-wrap:anywhere]">
      {isOwner && ready && first &&
        (!isClinic || !records.length) && <section aria-label="Getting started" className="rounded-2xl border border-emerald-800 bg-emerald-950/30 p-5 sm:p-7">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">Getting started</p>
          <h2 className="mt-2 text-2xl font-semibold text-white">{isClinic ? 'Open your clinic workspace' : 'Create your first invoice'}</h2>
          <p className="mt-2 max-w-xl text-sm text-zinc-300">{isClinic
            ? 'Set up your clinic, add patients and create bills from the clinic workspace.'
            : ['services', 'software'].includes(business?.industry ?? '')
              ? 'Add a service, set your fee and record payment. You can share the PDF as soon as you save.'
              : 'Add an item while you bill. Choose how much you received, then print or share the invoice.'}</p>
          <div className="mt-5 flex flex-wrap items-center gap-4 text-sm font-semibold">
            <Link href={isClinic ? '/clinic' : '/sales/new'} className="rounded-xl bg-emerald-400 px-4 py-3 text-black">{isClinic ? 'Open clinic' : 'Create first invoice'}</Link>
            {!isClinic && checkPermission('inventory', 'edit') && <Link href="/inventory/import" className="text-emerald-200 underline">Import items</Link>}
            {!isClinic && checkPermission('expenses', 'edit') && <Link href="/expenses?new=1" className="text-emerald-200 underline">Record an expense</Link>}
          </div>
        </section>}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">{business?.name}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">Today</h1>
          <p className="mt-1 text-sm text-zinc-400">{format(months[0], 'EEEE, d MMM yyyy')} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
        </div>
        <div className="flex items-center gap-2">
          {businessId && checkPermission('aiTools') && <ChatAssistant inline />}
          <button type="button" onClick={refresh} disabled={loading} className={action + ' gap-2'}>
            <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} />{loading ? 'Updating…' : 'Refresh records'}
          </button>
        </div>
      </header>
      {missing && !loading && <p role="alert" className="text-sm text-amber-300">Some records are unavailable. Refresh before using these totals.</p>}
      {isClinic && checkPermission('clinic') && <p className="text-sm">These figures cover the general business books. <Link className="text-emerald-300 underline" href="/clinic/cashflow">Review clinic cash flow</Link></p>}

      <div className="flex flex-wrap gap-2">
        {checkPermission('sales', 'edit') && <Link href="/sales/new" className={action + ' gap-1 bg-emerald-400 text-black hover:bg-emerald-300'}><Plus size={16} />New invoice</Link>}
        {checkPermission('purchases', 'edit') && <Link href="/purchases/new" className={action + ' gap-2'}><ShoppingBag size={16} />New bill</Link>}
        {checkPermission('expenses', 'edit') && <Link href="/expenses?new=1" className={action + ' gap-2'}><ReceiptText size={16} />Add expense</Link>}
        {showDay && <a href="#closing-check" className={action} onClick={() => {
          const check = document.getElementById('closing-check');
          if (check instanceof HTMLDetailsElement) check.open = true;
        }}>Check closing balance</a>}
      </div>

      {businessId && isOwner && <div id="briefing" className="scroll-mt-6"><DailyBriefing /></div>}
      {isOwner && businessId && !loading && ready && sales && purchases && costs && bank && stock &&
        stockBusiness === businessId && bankBusiness === businessId && expenseBusiness === businessId &&
        <BusinessHealth key={businessId + ':' + day + ':' + revision} businessId={businessId} today={day}
          records={records} items={items} expenses={expenses} movements={movements}
          opening={accounts.length ? Math.round(manual * 100) : null} />}

      {showDay && <section aria-label="Today’s figures" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {(['sales', 'receipts', 'expenses', 'payments'] as const).map(key => available[key] && <button key={key}
          onClick={() => open(key)} className={panel + ' flex flex-col text-left hover:border-emerald-400/60'}>
          <span className="flex w-full items-center justify-between gap-1 text-sm font-medium">{categories[key]}<ArrowUpRight size={16} className="shrink-0 text-zinc-400" /></span>
          <strong className={'my-2 block text-xl tracking-tight tabular-nums sm:text-2xl ' + (key === 'receipts' ? 'text-emerald-300' : 'text-white')}>{money(key)}</strong>
          <span className={label}>{{ sales: 'After returns · incl. GST', receipts: 'Includes earlier dues', expenses: 'Excludes stock losses', payments: 'Paid against bills' }[key]}</span>
        </button>)}
      </section>}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={panel}>
          <h2 className={title}>Needs attention</h2>
          <div className="mt-2 divide-y divide-white/10">
            {(['overdue', 'today', 'stock'] as const).map(key => available[key] && <button key={key} onClick={() => open(key)}
              className="flex min-h-12 w-full items-center justify-between gap-2 py-2 text-left text-sm hover:text-white">
              <span>{categories[key]} · {groups[key].count}</span>
              <strong className={groups[key].count ? 'text-amber-300' : 'text-zinc-400'}>{key === 'stock' ? 'Review' : money(key)} ›</strong>
            </button>)}
            {sales && <Link href="/sales/collections" className="block py-3 text-sm font-semibold text-emerald-300">Collections &amp; follow-ups ›</Link>}
            {businessId && isOwner && <Decisions key={businessId + ':' + revision} businessId={businessId} />}
            {!isOwner && (checkPermission('purchases') || checkPermission('expenses')) &&
              <Link href="/approvals" className="block py-3 text-sm text-emerald-300">My approval requests ›</Link>}
            {!isOwner && !sales && !stock && !checkPermission('purchases') && !checkPermission('expenses') &&
              <p className="py-3 text-sm text-zinc-400">Available tasks depend on your workspace permissions.</p>}
          </div>
          {sales && <p className={label}>Only invoices with a due date appear in deadline counts.</p>}
        </section>

        <section className={panel}>
          <h2 className={title}>Outstanding balances</h2>
          <p className={label + ' mt-1'}>All dates · after recorded payments and returns</p>
          {(['customers', 'suppliers'] as const).map(key => available[key] && <button key={key} onClick={() => open(key)}
            className="flex min-h-14 w-full flex-wrap items-center justify-between gap-2 border-b border-white/10 py-2 text-sm">
            <span>{categories[key]} · {groups[key].count}</span><strong className="text-white">{money(key)} ›</strong>
          </button>)}
          {bank && <Link href="/banking" className="flex min-h-12 flex-wrap items-center justify-between gap-2 text-sm">Manual bank &amp; cash <strong>{rupees(moneyPaise(manual))} ›</strong></Link>}
          {partyReady && salesAvailable && purchasesAvailable && <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-emerald-300">Party balances with opening entries</summary>
            <p className="mt-2">Receivable {rupees(moneyPaise(amounts.totalReceivables))} · Payable {rupees(moneyPaise(amounts.totalPayables))}</p>
            <p className={label}>Opening balances and unallocated payments can differ from open documents.</p>
            {bank && <p className="mt-2">Manual cash + receivables − payables <strong>{rupees(moneyPaise(manual) + moneyPaise(amounts.totalReceivables) - moneyPaise(amounts.totalPayables))}</strong></p>}
            <Link className="my-2 inline-block underline" href="/parties">Open Parties</Link>
          </details>}
          {reports && <div className="mt-3 flex flex-wrap gap-3 text-sm text-emerald-300">
            {isOwner && <Link href="/reports/performance">Profitability ›</Link>}
            {isOwner && <Link href="/reports?view=forecast">Cash flow forecast ›</Link>}
            {sales && <Link href="/reports?view=receivables_aging">Customer aging ›</Link>}
            {purchases && <Link href="/reports?view=payables_aging">Supplier aging ›</Link>}
          </div>}
          {!sales && !purchases && !bank && <p className="mt-3 text-sm">{loading ? 'Loading balances…' : 'Balances unavailable'}</p>}
        </section>
      </div>
      {showDay && <ClosingCheck key={businessId + ':' + day} day={day} net={net} reports={reports} banking={checkPermission('banking')} />}

      {showDay && <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className={title}>Operating cash flow</h2>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Cash flow period">
            {[['this_month', 'This Month'], ['month_select', 'Month-by-Month'], ['all_time', 'All Time / Total']].map(([value, text]) =>
              <button type="button" key={value} className={action + ' aria-pressed:border-emerald-400 aria-pressed:text-emerald-300'}
                aria-pressed={timeframe === value} onClick={() => setTimeframe(value)}>{text}</button>)}
            {timeframe === 'month_select' && <select className="min-h-11 rounded-lg bg-zinc-800 px-2" aria-label="Cash flow month"
              value={offset} onChange={event => setOffset(Number(event.target.value))}>
              {months.map((d, i) => <option key={i} value={i}>{format(d, 'MMMM yyyy')}</option>)}
            </select>}
          </div>
        </div>
        <p className="my-4 text-sm text-zinc-400">{month ? format(month, 'MMMM yyyy') : 'All dates'} · Recorded payments and expenses</p>
        <dl className="grid gap-4 sm:grid-cols-3">
          {([['Inflows', period.inflows], ['Outflows', period.outflows], ['Net movement', period.net]] as const).map(([name, value]) =>
            <div key={name}><dt className={label}>{name}</dt><dd className="text-xl font-semibold tabular-nums">{flow(value)}</dd></div>)}
        </dl>
        {period.inflows !== null && period.outflows !== null && ready && !expenseLoading && period.inflows + period.outflows > 0 &&
          <div aria-hidden className="mt-3 h-2 overflow-hidden rounded-lg bg-amber-300"><div className="h-full bg-emerald-400" style={{ width: period.inflows * 100 / (period.inflows + period.outflows) + '%' }} /></div>}
        <h3 className="mb-3 mt-6 font-semibold text-white">Last seven days</h3>
        <div className="grid grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 text-xs tabular-nums sm:text-sm">
          <span>Day</span><span className="text-emerald-300">Inflows</span><span className="text-amber-300">Outflows</span>
          {week.map(d => <div key={d.day} className="contents"><span>{d.day}</span>
            {[d.inflows, d.outflows].map((value, i) => <div key={i} className="relative py-1">
              {ready && !expenseLoading && value !== null && <div aria-hidden className={'absolute inset-y-0 left-0 rounded ' + (i ? 'bg-amber-300/15' : 'bg-emerald-400/20')} style={{ width: value * 100 / peak + '%' }} />}
              <span className="relative px-1">{flow(value)}</span>
            </div>)}
          </div>)}
        </div>
        <p className={label + ' mt-3'}>A dash means data is loading or unavailable for your role. The period selector applies only to the three totals above.</p>
      </section>}

      {ready && <div className="grid gap-4 lg:grid-cols-2">
        <section className={panel}>
          <h2 className={title}>Recent transactions</h2>
          {!recent.length && <p className="mt-3 text-sm text-zinc-400">No transactions yet.</p>}
          {recent.map(row => <Link key={row.id} href={transactionLink(row)} prefetch={false}
            className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 py-3 text-sm last:border-0">
            <span>{row.partyName || row.number}<span className={label + ' block'}>{documentTypes[row.type]} · {row.date?.slice(0, 10)}</span></span>
            <strong>{rupees(moneyPaise(row.grandTotal))} ›</strong>
          </Link>)}
        </section>
        <section className={panel}>
          <h2 className={title}>Top parties</h2>
          <p className={label + ' mt-1'}>All visible sales and purchases less returns</p>
          {!top.length && <p className="mt-3 text-sm text-zinc-400">No positive volume yet.</p>}
          {top.map((row, i) => <div key={i} className="mt-4 text-sm">
            <div className="flex flex-wrap justify-between gap-2"><span>{row.name}</span><strong>{rupees(row.volume)}</strong></div>
            <div className="mt-1 h-1 rounded bg-emerald-400" style={{ width: row.volume * 100 / top[0].volume + '%' }} />
          </div>)}
        </section>
      </div>}
      {review && available[review.key] && <ReviewDialog selected={review.key} group={groups[review.key]} offset={review.offset}
        close={() => setReview(undefined)} move={next => setReview({ ...review, offset: next })} />}
    </div>
  );
}
