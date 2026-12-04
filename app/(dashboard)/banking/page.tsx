'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useBankStore } from '@/store/useBankStore';
import { useTransactionStore } from '@/store/useTransactionStore';
import {
  Plus, Building2, Wallet, Edit, Trash2, ShieldCheck, Zap, QrCode, Award, Landmark, DollarSign, TrendingUp
} from 'lucide-react';
import { useNotificationStore } from '@/store/useNotificationStore';
import { useAuth } from '@/hooks/useAuth';
import { invoicePresentation } from '@/lib/sales/invoicePresentation';
import { isPostedTransaction } from '@/lib/parties/ledger';
import { formatAccountBalance, manualAccountTotals } from '@/lib/banking/accounts';
import { workspaceRevision } from '@/lib/workspace/revision';

type FintechTab = 'accounts' | 'credit_score' | 'loans' | 'invoice_discounting' | 'payments' | 'ekyc' | 'schemes';
const panelClass = 'max-w-3xl space-y-5 rounded-2xl border border-white/10 bg-[#0A0A0A] p-5 sm:p-8';
const actionClass = 'inline-block rounded-xl bg-[#33D17A] px-4 py-2.5 text-sm font-semibold text-[#062E1B] disabled:opacity-50';

export default function BankingPage() {
  const { accounts, accountsReady, isLoading: accountsLoading, fetchAccounts, deleteAccount } = useBankStore();
  const { transactions } = useTransactionStore();
  const { addNotification } = useNotificationStore();
  const { isOwner, checkPermission } = useAuth();
  const canEdit = checkPermission('banking', 'edit');
  const deleteBusy = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [activeTab, setActiveTab] = useState<FintechTab>('accounts');

  const [kycDemoComplete, setKycDemoComplete] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [requestedLoanAmount, setRequestedLoanAmount] = useState(250000);
  const [loanPreview, setLoanPreview] = useState<number>();
  const [discountingInvoiceId, setDiscountingInvoiceId] = useState('');

  const handleDelete = async (id: string, name: string) => {
    if (!isOwner || deleteBusy.current || !confirm(`Delete the account “${name}”?`)) return;
    const isCurrent = workspaceRevision.capture();
    deleteBusy.current = true;
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteAccount(id);
      if (isCurrent()) addNotification(`Account ${name} deleted.`, 'success');
    } catch {
      if (isCurrent()) setDeleteError('The account could not be deleted. Try again.');
    } finally {
      deleteBusy.current = false;
      if (isCurrent()) setDeleting(false);
    }
  };

  const balances = manualAccountTotals(accounts);

  const unpaidSalesInvoices = transactions.flatMap(row => {
    if (row.type !== 'sale_invoice') return [];
    const { canPay, due } = invoicePresentation(row);
    return canPay && due !== null ? [{ ...row, due }] : [];
  });
  const selectedInvoice = unpaidSalesInvoices.find(row => row.id === selectedInvoiceId);
  const discountingInvoice = unpaidSalesInvoices.find(row => row.id === discountingInvoiceId);
  const postedSales = transactions.filter(row => row.type === 'sale_invoice' && isPostedTransaction(row));
  const paidPercent = postedSales.length ? Math.round(postedSales.filter(row => row.status === 'paid').length / postedSales.length * 100) : 0;
  const totalSalesVolume = postedSales.reduce((sum, sale) => sum + sale.grandTotal, 0);

  function selectInvoice(value: string, onChange: (id: string) => void) {
    return unpaidSalesInvoices.length ? (
      <label className="grid gap-2 text-sm text-zinc-300">
        Outstanding sales invoice
        <select value={value} onChange={event => onChange(event.target.value)} className="rounded-xl border border-white/15 bg-[#111] px-4 py-2.5 text-white">
          <option value="">Choose an invoice</option>
          {unpaidSalesInvoices.map(row => <option key={row.id} value={row.id}>{row.number} · {row.partyName} · {formatAccountBalance(row.due)} due</option>)}
        </select>
      </label>
    ) : <p className="text-sm text-zinc-400">No outstanding sales invoices are available in this workspace.</p>;
  }

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-12 w-full pt-4">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-3xl font-heading font-semibold tracking-tight text-white leading-tight">Banking & MSME Credit Hub</h1>
          </div>
          <p className="text-sm font-medium text-zinc-400 mt-1">Manual accounts, invoice payments, and financing demos.</p>
        </div>

        {canEdit && <div className="flex gap-2">
          <Link href="/banking/new" className="flex items-center gap-2 bg-[#33D17A] text-[#062E1B] font-heading font-bold text-xs px-4 py-2.5 rounded-xl hover:bg-[#33D17A]/90 transition-all shadow-md">
            <Plus className="h-4 w-4 stroke-[3]" /> Add Account
          </Link>
        </div>}
      </div>

      {/* TOP NAVIGATION TABS */}
      <div className="flex overflow-x-auto gap-2 border-b border-white/[0.08] pb-3 layout-scrollbar">
        <button onClick={() => setActiveTab('accounts')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'accounts' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <Building2 className="w-4 h-4" /> Bank Accounts & Cash ({accounts.length})
        </button>
        <button onClick={() => setActiveTab('credit_score')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'credit_score' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <Award className="w-4 h-4" /> Sales indicators
        </button>
        <button onClick={() => setActiveTab('loans')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'loans' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <Zap className="w-4 h-4" /> Loan demo
        </button>
        <button onClick={() => setActiveTab('invoice_discounting')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'invoice_discounting' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <DollarSign className="w-4 h-4" /> Invoice financing demo
        </button>
        <button onClick={() => setActiveTab('payments')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'payments' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <QrCode className="w-4 h-4" /> Invoice UPI payments
        </button>
        <button onClick={() => setActiveTab('ekyc')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'ekyc' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <ShieldCheck className="w-4 h-4" /> Verification demo
        </button>
        <button onClick={() => setActiveTab('schemes')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'schemes' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <Landmark className="w-4 h-4" /> Government schemes
        </button>
      </div>

      {/* 1. ACCOUNTS & CASH TAB */}
      {activeTab === 'accounts' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-[#0A0A0A] border border-white/[0.04] rounded-2xl p-6 text-white shadow-sm">
              <div className="flex items-center gap-3 mb-3 text-blue-400">
                <Building2 className="h-5 w-5" />
                <h3 className="text-[10px] font-mono font-bold tracking-wider uppercase">Total Bank Balance</h3>
              </div>
              <p className="text-3xl font-heading font-bold">{accountsReady ? formatAccountBalance(balances.bank) : '—'}</p>
            </div>

            <div className="bg-[#0A0A0A] border border-white/[0.04] rounded-2xl p-6 text-white shadow-sm">
              <div className="flex items-center gap-3 mb-3 text-[#33D17A]">
                <Wallet className="h-5 w-5" />
                <h3 className="text-[10px] font-mono font-bold tracking-wider uppercase">Cash in Hand</h3>
              </div>
              <p className="text-3xl font-heading font-bold">{accountsReady ? formatAccountBalance(balances.cash) : '—'}</p>
            </div>

            <div className="bg-[#0A0A0A] border border-white/[0.04] rounded-2xl p-6 text-white shadow-sm">
              <div className="flex items-center gap-3 mb-3 text-amber-400">
                <TrendingUp className="h-5 w-5" />
                <h3 className="text-[10px] font-mono font-bold tracking-wider uppercase">Total Liquidity</h3>
              </div>
              <p className="text-3xl font-heading font-bold">{accountsReady ? formatAccountBalance(balances.total) : '—'}</p>
            </div>
          </div>

          <div className="bg-[#0A0A0A] rounded-2xl shadow-sm border border-white/[0.04] overflow-hidden">
            <div className="p-5 border-b border-white/[0.04] bg-[#111]">
              <h2 className="font-bold text-white text-lg">Manual bank and cash accounts</h2>
              <p className="mt-1 text-sm text-zinc-400">Totals use the current balances recorded for each account.</p>
            </div>

            {deleteError && <p role="alert" className="p-4 text-sm text-red-300">{deleteError}</p>}
            {accountsLoading ? (
              <div className="p-8 text-center text-zinc-500 font-medium">Loading accounts...</div>
            ) : !accountsReady ? (
              <div className="space-y-2 p-8 text-center text-zinc-300">
                <p role="alert">Accounts could not be loaded.</p>
                <button type="button" onClick={() => void fetchAccounts()} className="text-emerald-300 underline">Try again</button>
              </div>
            ) : accounts.length === 0 ? (
              <div className="p-16 text-center text-zinc-500">
                <p className="font-medium">No accounts found.</p>
                {canEdit && <Link href="/banking/new" className="text-[#33D17A] font-bold hover:underline mt-2 inline-block">
                  Add your first bank account or cash register
                </Link>}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-medium">
                  <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-wider text-zinc-500 border-b border-white/[0.04]">
                    <tr>
                      <th className="px-6 py-4">Account Name</th>
                      <th className="px-6 py-4">Details</th>
                      <th className="px-6 py-4 text-right">Balance</th>
                      <th scope="col" className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {accounts.map((account) => (
                      <tr key={account.id} className="hover:bg-white/[0.02] transition-colors group">
                        <td className="px-6 py-4 font-bold text-white text-sm flex items-center gap-4">
                          {account.type === 'bank' ? (
                            <div className="p-2 bg-blue-500/10 text-blue-400 rounded-lg"><Building2 className="h-4 w-4" /></div>
                          ) : (
                            <div className="p-2 bg-[#33D17A]/10 text-[#33D17A] rounded-lg"><Wallet className="h-4 w-4" /></div>
                          )}
                          {account.name}
                        </td>
                        <td className="px-6 py-4">
                          {account.type === 'bank' ? (
                            <div>
                              <p className="text-zinc-300 font-semibold text-sm">{account.accountNumber || 'N/A'}</p>
                              <p className="text-[10px] font-mono text-zinc-500 uppercase mt-0.5">{account.ifscCode}</p>
                            </div>
                          ) : (
                            <span className="text-zinc-500 text-[10px] uppercase font-mono font-semibold">Cash Register</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <span className={`font-bold text-base ${account.currentBalance < 0 ? 'text-red-500' : 'text-[#33D17A]'}`}>
                            {formatAccountBalance(account.currentBalance)}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          {account.type === 'bank' && <Link aria-label={`Reconcile ${account.name}`} href={`/banking/${encodeURIComponent(account.id)}/reconciliation`} className="inline-block rounded-lg px-2 py-1 text-emerald-400 hover:underline">
                            Reconcile
                          </Link>}
                          {canEdit && <Link aria-label={`Edit ${account.name}`} href={`/banking/${encodeURIComponent(account.id)}`} className="inline-block text-zinc-400 hover:text-white p-2 transition-colors rounded-lg hover:bg-white/5">
                            <Edit className="h-4 w-4" />
                          </Link>}
                          {isOwner && !account.hasStatements && <button type="button" aria-label={`Delete ${account.name}`} disabled={deleting} onClick={() => handleDelete(account.id, account.name)} className="text-zinc-400 hover:text-red-400 p-2 ml-1 transition-colors rounded-lg hover:bg-red-500/10 disabled:opacity-50">
                            <Trash2 className="h-4 w-4" />
                          </button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'credit_score' && (
        <section className={panelClass}>
          <h2 className="text-xl font-heading font-semibold text-white">Sales and collection indicators</h2>
          <p className="text-sm text-zinc-400">Based on posted sales visible in this workspace. These figures do not determine credit eligibility.</p>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div><dt className="text-sm text-zinc-400">Posted sales value</dt><dd className="text-xl font-semibold text-white">{formatAccountBalance(totalSalesVolume)}</dd></div>
            <div><dt className="text-sm text-zinc-400">Invoices marked paid</dt><dd className="text-xl font-semibold text-white">{postedSales.length ? `${paidPercent}%` : 'No posted sales'}</dd></div>
          </dl>
        </section>
      )}
      {activeTab === 'loans' && (
        <section className={panelClass}>
          <h2 className="text-xl font-heading font-semibold text-white">Working capital loan demo</h2>
          <p className="text-sm text-zinc-400">Try a sample repayment calculation. No application is sent and no lender decision is made.</p>
          <label className="grid gap-2 text-sm text-zinc-300">
            Sample amount {formatAccountBalance(requestedLoanAmount)}
            <input type="range" min={25000} max={500000} step={25000} value={requestedLoanAmount}
              onChange={event => { setRequestedLoanAmount(Number(event.target.value)); setLoanPreview(undefined); }} className="w-full accent-[#33D17A]" />
          </label>
          <p className="text-sm text-zinc-400">This example spreads the principal and an illustrative 12% charge over 12 months.</p>
          <button type="button" onClick={() => setLoanPreview(requestedLoanAmount * 1.12 / 12)} className={actionClass}>Calculate sample repayment</button>
          {loanPreview !== undefined && <p role="status" className="text-sm text-zinc-200">Illustrative monthly repayment {formatAccountBalance(loanPreview)}.</p>}
        </section>
      )}
      {activeTab === 'invoice_discounting' && (
        <section className={panelClass}>
          <h2 className="text-xl font-heading font-semibold text-white">Invoice financing demo</h2>
          <p className="text-sm text-zinc-400">Preview a sample advance based on the outstanding invoice balance. No funding request is sent.</p>
          {selectInvoice(discountingInvoice?.id ?? '', setDiscountingInvoiceId)}
          {discountingInvoice && <p role="status" className="text-sm text-zinc-200">Illustrative 85% advance {formatAccountBalance(discountingInvoice.due * 0.85)}.</p>}
        </section>
      )}
      {activeTab === 'payments' && (
        <section className={panelClass}>
          <h2 className="text-xl font-heading font-semibold text-white">Invoice UPI payments</h2>
          <p className="text-sm text-zinc-400">Open an outstanding sales invoice to see its payment QR when your workspace has a UPI ID. Record payments in the invoice after you receive them.</p>
          {selectInvoice(selectedInvoice?.id ?? '', setSelectedInvoiceId)}
          {selectedInvoice && <Link href={`/sales/${encodeURIComponent(selectedInvoice.id)}`} className={actionClass}>Open invoice payment details</Link>}
        </section>
      )}
      {activeTab === 'ekyc' && (
        <section className={panelClass}>
          <h2 className="text-xl font-heading font-semibold text-white">Identity verification demo</h2>
          <p className="text-sm text-zinc-400">This example uses sample data. It collects no identifiers and does not verify an identity.</p>
          <button type="button" onClick={() => setKycDemoComplete(true)} disabled={kycDemoComplete} className={actionClass}>Run verification demo</button>
          {kycDemoComplete && <p role="status" className="text-sm text-zinc-200">Demo complete. Your identity verification status has not changed.</p>}
        </section>
      )}
      {activeTab === 'schemes' && (
        <section className={panelClass}>
          <h2 className="text-xl font-heading font-semibold text-white">Government scheme information</h2>
          <p className="text-sm text-zinc-400">Review eligibility and application details on the official sites.</p>
          <ul className="space-y-2 text-sm text-emerald-300">
            <li><a href="https://kviconline.gov.in/pmegpeportal/pmegphome/" target="_blank" rel="noreferrer" className="underline">PMEGP portal</a></li>
            <li><a href="https://www.cgtmse.in/" target="_blank" rel="noreferrer" className="underline">CGTMSE website</a></li>
          </ul>
        </section>
      )}
    </div>
  );
}
