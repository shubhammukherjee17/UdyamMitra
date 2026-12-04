'use client';

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { collection, getDocsFromServer, query, where } from 'firebase/firestore';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import Papa from 'papaparse';
import { auth, db } from '@/lib/firebase/config';
import { usePermission } from '@/hooks/useAuth';
import { formatAccountBalance, type BankAccount } from '@/lib/banking/accounts';
import {
  exactCandidate, expenseCandidate, parseStatementCsv, parseStatementMoney, paymentCandidate, statementFileLimit, statementRowLimit,
  statementTotals, type BankStatement, type BankStatementLine, type MatchCandidate, type ReconciliationRequest, type StatementRow,
} from '@/lib/banking/reconciliation';
import { workspaceRevision } from '@/lib/workspace/revision';
import { useBankStore } from '@/store/useBankStore';
import { useExpenseStore } from '@/store/useExpenseStore';
import { useTransactionStore } from '@/store/useTransactionStore';

const field = 'rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-white';
const button = 'rounded-lg bg-emerald-500 px-3 py-2 font-semibold text-black disabled:opacity-50';
const section = 'space-y-4 rounded-xl border border-zinc-800 bg-[#141414] p-5';
const formatPaise = (value: number) => formatAccountBalance(value / 100);
const candidateKey = ({ kind, recordId }: Pick<MatchCandidate, 'kind' | 'recordId'>) => `${kind}:${recordId}`;

type LocalRequest<T = ReconciliationRequest> = T extends ReconciliationRequest ? Omit<T, 'accountId' | 'businessId'> : never;

export default function ReconciliationPage() {
  const { id } = useParams<{ id: string }>();
  const { businessId, accounts, isLoading, accountsReady } = useBankStore();
  const account = accounts.find(row => row.id === id && row.type === 'bank');
  if (!businessId || !account) {
    return <p className="p-8 text-zinc-400">{isLoading ? 'Loading accounts…' : accountsReady ? 'Bank account not found.' : 'Bank accounts are unavailable.'}</p>;
  }
  return <Reconciliation key={JSON.stringify([businessId, id])} businessId={businessId} account={account} />;
}

function Reconciliation({ businessId, account }: { businessId: string; account: BankAccount }) {
  const canEdit = usePermission('banking', 'edit');
  const transactions = useTransactionStore(state => state.transactions);
  const { expenses, businessId: expenseBusinessId, fetchData: fetchExpenses } = useExpenseStore();
  const fetchAccounts = useBankStore(state => state.fetchAccounts);
  const [refresh, setRefresh] = useState(0);
  const [statements, setStatements] = useState<BankStatement[]>();
  const [selected, setSelected] = useState('');
  const [loadedRows, setLoadedRows] = useState<{ statementId: string; version: number; rows: StatementRow[] }>();
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [message, setMessage] = useState('');
  const [parsed, setParsed] = useState<BankStatementLine[]>();
  const [opening, setOpening] = useState('');
  const [closing, setClosing] = useState('');
  const [fileKey, setFileKey] = useState(0);
  const [pending, setPending] = useState(false);
  const [activeRow, setActiveRow] = useState('');
  const [manual, setManual] = useState('');
  const working = useRef(false);
  const fileVersion = useRef(0);
  const statementId = selected || statements?.[0]?.id;
  const statement = statements?.find(row => row.id === statementId);
  const rows = loadedRows?.statementId === statementId && loadedRows?.version === refresh ? loadedRows.rows : undefined;

  useEffect(() => {
    if (expenseBusinessId === businessId) void fetchExpenses();
  }, [businessId, expenseBusinessId, fetchExpenses]);

  useEffect(() => {
    const isCurrent = workspaceRevision.capture();
    let active = true;
    const ref = collection(db, 'businesses', businessId, 'bank_accounts', account.id, 'statements');
    void getDocsFromServer(ref).then(result => {
      if (!active || !isCurrent()) return;
      setStatements(result.docs.map(row => ({ ...row.data(), id: row.id } as BankStatement))
        .sort((a, b) => b.importedAt.localeCompare(a.importedAt) || b.id.localeCompare(a.id)));
    }).catch(() => {
      if (active && isCurrent()) setLoadError('Could not load bank statements.');
    });
    return () => { active = false; };
  }, [businessId, account.id, refresh]);

  useEffect(() => {
    if (!statementId) return;
    const isCurrent = workspaceRevision.capture();
    let active = true;
    const ref = collection(db, 'businesses', businessId, 'bank_accounts', account.id, 'statement_rows');
    void getDocsFromServer(query(ref, where('statementId', '==', statementId))).then(result => {
      if (active && isCurrent()) setLoadedRows({ statementId, version: refresh,
        rows: result.docs.map(row => ({ ...row.data(), id: row.id } as StatementRow)).sort((a, b) => a.position - b.position) });
    }).catch(() => {
      if (active && isCurrent()) setLoadError('Could not load statement rows.');
    });
    return () => { active = false; };
  }, [businessId, account.id, statementId, refresh]);

  const ids = new Map(transactions.map(row => [row.id, row.number]));
  const candidates = [
    ...transactions.map(row => paymentCandidate(row, account.id, row.linkedInvoiceId ? ids.get(row.linkedInvoiceId) : undefined)),
    ...expenses.map(expenseCandidate),
  ].filter((entry): entry is MatchCandidate => entry !== null);
  const labeled = new Map(candidates.map(entry => [candidateKey(entry), entry]));
  const claimed = new Set(rows?.flatMap(row => row.match ? [candidateKey(row.match)] : []));
  const totals = statement && rows?.length === statement.rowCount ? statementTotals(statement.openingPaise, statement.closingPaise, rows) : null;

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const version = ++fileVersion.current;
    const isCurrent = workspaceRevision.capture();
    setParsed(undefined);
    setActionError('');
    if (!file) return;
    try {
      if (file.size > statementFileLimit) throw new Error('Use a CSV file under 256 KB.');
      const result = parseStatementCsv(await file.text());
      if (isCurrent() && version === fileVersion.current) setParsed(result);
    } catch (error) {
      if (isCurrent() && version === fileVersion.current) setActionError(error instanceof Error ? error.message : 'Could not read this CSV.');
    }
  }

  async function post(input: LocalRequest) {
    if (!canEdit || working.current) return;
    const user = auth.currentUser;
    if (!user) return;
    const isCurrent = workspaceRevision.capture();
    working.current = true;
    setPending(true);
    setActionError('');
    setMessage('');
    try {
      const token = await user.getIdToken();
      if (!isCurrent() || auth.currentUser !== user) return;
      const response = await fetch('/api/banking/reconciliation', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, businessId, accountId: account.id }),
      });
      const result = await response.json().catch(() => null) as { statementId?: string; alreadyImported?: boolean; error?: string } | null;
      if (!isCurrent() || auth.currentUser !== user) return;
      if (!response.ok || !result) throw new Error(result?.error ?? 'Could not save. Try again.');
      if (result.statementId) {
        setSelected(result.statementId);
        setMessage(result.alreadyImported ? 'This statement was already imported.' : 'Bank statement imported.');
        setParsed(undefined);
        setFileKey(old => old + 1);
        void fetchAccounts();
      } else {
        setMessage(input.action === 'unmatch' ? 'Match removed.' : 'Statement row matched.');
      }
      setActiveRow('');
      setManual('');
      setLoadError('');
      setRefresh(old => old + 1);
    } catch (error) {
      if (isCurrent()) setActionError(error instanceof Error ? error.message : 'Could not save. Try again.');
    } finally {
      working.current = false;
      if (isCurrent()) setPending(false);
    }
  }

  function importStatement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!parsed) return;
    try {
      const openingPaise = parseStatementMoney(opening);
      const closingPaise = parseStatementMoney(closing);
      void post({ action: 'import', openingPaise, closingPaise, rows: parsed });
    } catch {
      setActionError('Enter valid INR opening and closing balances with up to two decimals.');
    }
  }

  function saveMatch(row: StatementRow, candidate: MatchCandidate) {
    void post({ action: 'match', rowId: row.id, kind: candidate.kind, recordId: candidate.recordId, matchId: crypto.randomUUID() });
  }

  function downloadReport() {
    if (!statement || !rows || !totals) return;
    const csv = Papa.unparse([
      ['Opening balance', statement.openingPaise / 100],
      ['Statement closing balance', statement.closingPaise / 100],
      ['Reconciled balance', totals.reconciledPaise / 100],
      ['Difference', totals.differencePaise / 100],
      [],
      ['Date', 'Transaction ID', 'Description', 'Debit', 'Credit', 'Status', 'Matched movement'],
      ...rows.map(row => [row.date, row.reference, row.description, row.amountPaise < 0 ? -row.amountPaise / 100 : '',
        row.amountPaise > 0 ? row.amountPaise / 100 : '', row.match ? 'Matched' : 'Unmatched',
        row.match ? labeled.get(candidateKey(row.match))?.label ?? 'Recorded movement' : '']),
    ], { escapeFormulae: true });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `reconciliation-${statement.firstDay}-${statement.lastDay}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12 text-sm text-zinc-300">
      <Link href="/banking" className="text-emerald-400 hover:underline">Back to Banking</Link>
      <header>
        <h1 className="text-2xl font-semibold text-white">Bank Statement Reconciliation</h1>
        <p className="mt-1">{account.name}</p>
      </header>
      {actionError && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-red-300">{actionError}</p>}
      {message && <p role="status" className="text-emerald-300">{message}</p>}
      {canEdit && (
        <form className={section} onSubmit={importStatement}>
          <h2 className="text-base font-semibold text-white">Import a Statement</h2>
          <p>Use a CSV with Date, Transaction ID, Description, Debit, and Credit. Use YYYY-MM-DD dates and a unique bank transaction ID for each row. Import up to {statementRowLimit} rows at a time.</p>
          <fieldset className="flex flex-wrap items-end gap-3" disabled={pending}>
            <label className="grid gap-1">Statement CSV<input key={fileKey} type="file" accept=".csv,text/csv" onChange={event => void readFile(event)} className={field} /></label>
            <label className="grid gap-1">Statement opening balance<input required value={opening} inputMode="decimal" onChange={event => setOpening(event.target.value)} className={field} /></label>
            <label className="grid gap-1">Statement closing balance<input required value={closing} inputMode="decimal" onChange={event => setClosing(event.target.value)} className={field} /></label>
            <button type="submit" disabled={!parsed || pending} className={button}>Import Statement</button>
          </fieldset>
          {parsed && <p role="status">{parsed.length} CSV rows ready to import.</p>}
        </form>
      )}
      {loadError ? (
        <p role="alert">{loadError} <button className="text-emerald-400 underline" onClick={() => { setLoadError(''); setRefresh(old => old + 1); }}>Try again</button></p>
      ) : !statements ? <p>Loading statements…</p> : !statements.length ? <p>No statements imported.</p> : (
        <section className={section}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="grid gap-1">Saved statement
              <select value={statementId} className={field} disabled={pending}
                onChange={event => { setSelected(event.target.value); setActiveRow(''); setManual(''); }}>
                {statements.map((entry, index) => <option key={entry.id} value={entry.id}>{entry.firstDay} to {entry.lastDay} · {entry.rowCount} rows · Import {statements.length - index}</option>)}
              </select>
            </label>
            {totals && <button type="button" onClick={downloadReport} className={field}>Download CSV Report</button>}
          </div>
          {statement && rows && totals ? (
            <>
              <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {[
                  ['Opening balance', statement.openingPaise], ['Statement closing balance', statement.closingPaise],
                  ['Reconciled balance', totals.reconciledPaise], ['Difference', totals.differencePaise],
                ].map(([label, value]) => <div key={label} className="rounded-lg bg-white/5 p-3"><dt>{label}</dt><dd className="font-semibold text-white">{formatPaise(Number(value))}</dd></div>)}
              </dl>
              <p>{totals.matched} matched · {totals.unmatched} unmatched</p>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead><tr>{['Date', 'Bank transaction', 'Amount', 'Status and match'].map(label => <th scope="col" key={label} className="p-3">{label}</th>)}</tr></thead>
                  <tbody>
                    {rows.map(row => (
                      <tr key={row.id} className="border-t border-zinc-800 align-top">
                        <td className="whitespace-nowrap p-3">{row.date}</td>
                        <td className="p-3"><p className="font-semibold text-white">{row.reference}</p>{row.description}</td>
                        <td className="whitespace-nowrap p-3">{formatPaise(row.amountPaise)}</td>
                        <td className="p-3">
                          {row.match ? (
                            <div className="space-y-2">
                              <p>Matched · {labeled.get(candidateKey(row.match))?.label ?? 'Recorded movement'}</p>
                              {canEdit && <button type="button" disabled={pending} className="text-emerald-400 underline"
                                onClick={() => row.match && void post({ action: 'unmatch', rowId: row.id, matchId: row.match.matchId })}>Remove Match</button>}
                            </div>
                          ) : (
                            <>
                              <p>Unmatched</p>
                              {canEdit && activeRow !== row.id && <button type="button" disabled={pending} className="text-emerald-400 underline"
                                onClick={() => { setActiveRow(row.id); setManual(''); }}>Match Transaction</button>}
                              {canEdit && activeRow === row.id && (
                                <MatchOptions row={row} candidates={candidates.filter(entry => entry.amountPaise === row.amountPaise && !claimed.has(candidateKey(entry)))}
                                  manual={manual} setManual={setManual} pending={pending} onMatch={candidate => saveMatch(row, candidate)} />
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : rows ? <p role="alert">The saved statement has an unexpected number of rows.</p> : <p>Loading statement rows…</p>}
        </section>
      )}
    </div>
  );
}

function MatchOptions({ row, candidates, manual, setManual, pending, onMatch }: {
  row: StatementRow; candidates: MatchCandidate[]; manual: string; setManual: (value: string) => void;
  pending: boolean; onMatch: (candidate: MatchCandidate) => void;
}) {
  const exact = exactCandidate(row, candidates);
  const chosen = candidates.find(candidate => candidateKey(candidate) === manual);
  if (!candidates.length) return <p className="mt-2 text-zinc-400">No available movements with this amount and direction.</p>;
  return (
    <div className="mt-2 grid min-w-48 gap-2">
      {exact && <button type="button" disabled={pending} onClick={() => onMatch(exact)} className={button}>Confirm exact match · {exact.label}</button>}
      <label className="grid gap-1">Recorded movement
        <select className={field} value={manual} disabled={pending} onChange={event => setManual(event.target.value)}>
          <option value="">Choose match manually</option>
          {candidates.map(candidate => <option key={candidateKey(candidate)} value={candidateKey(candidate)}>{candidate.date} · {candidate.label}</option>)}
        </select>
      </label>
      <button type="button" className={button} disabled={!chosen || pending} onClick={() => chosen && onMatch(chosen)}>Confirm manual match</button>
    </div>
  );
}
