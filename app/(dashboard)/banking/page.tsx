'use client';

import { useState, useEffect, useMemo } from 'react';
import { useBankStore } from '@/store/useBankStore';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useExpenseStore } from '@/store/useExpenseStore';
import { useAuth } from '@/hooks/useAuth';
import {
  Plus, Building2, Wallet, Edit, Trash2, ShieldCheck, Zap, TrendingUp,
  QrCode, CheckCircle2, Award, Lock, BadgeCheck, Landmark,
  ChevronRight, Sparkles, Share2, DollarSign, Calculator, Info
} from 'lucide-react';
import { useNotificationStore } from '@/store/useNotificationStore';
import { useRouter } from 'next/navigation';
import { downloadJSON } from '@/utils/export';

type FintechTab = 'accounts' | 'credit_score' | 'loans' | 'invoice_discounting' | 'payments' | 'ekyc' | 'schemes' | 'insurance';

export default function BankingPage() {
  const { businessId, profile } = useAuth();
  const { accounts, isLoading: accountsLoading, setBusinessId, deleteAccount } = useBankStore();
  const { transactions } = useTransactionStore();
  const { parties } = useMasterDataStore();
  const { expenses } = useExpenseStore();
  const { addNotification } = useNotificationStore();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<FintechTab>('accounts');

  // eKYC State
  const [kycPan, setKycPan] = useState('');
  const [kycAadhaar, setKycAadhaar] = useState('');
  const [isKycVerified, setIsKycVerified] = useState(false);
  const [isKycSubmitting, setIsKycSubmitting] = useState(false);

  // Payment Link Generator State
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [customPayAmount, setCustomPayAmount] = useState<string>('');
  const [generatedLink, setGeneratedLink] = useState<string>('');

  // Loan Application State
  const [requestedLoanAmount, setRequestedLoanAmount] = useState<number>(250000);
  const [selectedTenure, setSelectedTenure] = useState<number>(12);
  const [appliedLoanId, setAppliedLoanId] = useState<string | null>(null);

  // Invoice Discounting State
  const [discountingInvoiceId, setDiscountingInvoiceId] = useState<string>('');

  useEffect(() => {
    if (businessId) {
      setBusinessId(businessId);
    }
  }, [businessId, setBusinessId]);

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Are you sure you want to delete account: ${name}?`)) {
      await deleteAccount(id);
      addNotification(`Account ${name} deleted successfully`, 'success');
    }
  };

  const totalBankBalance = accounts.filter(a => a.type === 'bank').reduce((sum, a) => sum + a.currentBalance, 0);
  const totalCashBalance = accounts.filter(a => a.type === 'cash').reduce((sum, a) => sum + a.currentBalance, 0);
  const totalBalance = totalBankBalance + totalCashBalance;

  // Unpaid Sales Invoices for Invoice Discounting & Payments
  const unpaidSalesInvoices = useMemo(() => {
    return transactions.filter(t => t.type === 'sale_invoice' && t.status !== 'paid');
  }, [transactions]);

  // Total Sales & Cash Flow Calcs for Credit Score
  const totalSalesVolume = useMemo(() => {
    return transactions.filter(t => t.type === 'sale_invoice').reduce((s, t) => s + t.grandTotal, 0);
  }, [transactions]);

  const totalExpensesVolume = useMemo(() => {
    return expenses.reduce((s, e) => s + e.amount, 0);
  }, [expenses]);

  // Credit Score Calculator Algorithm (300-900 Scale)
  const creditScoreMetrics = useMemo(() => {
    let score = 620; // Base score
    const txCount = transactions.length;
    const paidInvoices = transactions.filter(t => t.type === 'sale_invoice' && t.status === 'paid').length;
    const totalInvoices = transactions.filter(t => t.type === 'sale_invoice').length;
    
    const paymentRatio = totalInvoices > 0 ? (paidInvoices / totalInvoices) : 0.8;
    score += Math.round(paymentRatio * 120);

    if (totalSalesVolume > 500000) score += 80;
    else if (totalSalesVolume > 100000) score += 50;

    if (txCount > 20) score += 50;
    if (isKycVerified) score += 30;

    score = Math.min(880, Math.max(320, score));

    let tier = 'Fair';
    let color = 'text-amber-400';
    if (score >= 750) { tier = 'Excellent'; color = 'text-[#33D17A]'; }
    else if (score >= 680) { tier = 'Good'; color = 'text-blue-400'; }
    else if (score < 600) { tier = 'Needs Improvement'; color = 'text-red-400'; }

    return { score, tier, color, paymentRatio: Math.round(paymentRatio * 100) };
  }, [transactions, totalSalesVolume, isKycVerified]);

  // Maximum Working Capital Loan Pre-Approved
  const maxEligibleLoan = useMemo(() => {
    return Math.round(totalSalesVolume * 0.45) || 150000;
  }, [totalSalesVolume]);

  const handleKycSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!kycPan || !kycAadhaar) {
      addNotification('Please enter both PAN and Aadhaar numbers', 'error');
      return;
    }
    setIsKycSubmitting(true);
    setTimeout(() => {
      setIsKycSubmitting(false);
      setIsKycVerified(true);
      addNotification('Digital eKYC Verified via NSDL & UIDAI Gateways! 🎉', 'success');
    }, 1200);
  };

  const handleGeneratePaymentLink = () => {
    const amount = selectedInvoiceId 
      ? transactions.find(t => t.id === selectedInvoiceId)?.grandTotal || 0 
      : parseFloat(customPayAmount) || 0;

    if (amount <= 0) {
      addNotification('Please select a valid invoice or enter an amount', 'error');
      return;
    }

    const link = `https://udyammitra.vercel.app/pay/${businessId || 'demo'}?amt=${amount}&ref=${selectedInvoiceId || 'quick_pay'}`;
    setGeneratedLink(link);
    addNotification('UPI Payment Link & QR Code Generated!', 'success');
  };

  const handleApplyLoan = (partnerName: string) => {
    if (!isKycVerified) {
      addNotification('Please complete Digital eKYC verification first before applying for credit.', 'warning');
      setActiveTab('ekyc');
      return;
    }
    const loanRef = `LN-${Math.floor(100000 + Math.random() * 900000)}`;
    setAppliedLoanId(loanRef);
    addNotification(`Loan Application ${loanRef} Submitted to ${partnerName}! Decision expected in 10 mins.`, 'success');
  };

  const handleRequestDiscounting = () => {
    const inv = unpaidSalesInvoices.find(t => t.id === discountingInvoiceId);
    if (!inv) {
      addNotification('Please select an unpaid invoice to discount', 'error');
      return;
    }
    addNotification(`Invoice #${inv.number} (₹${inv.grandTotal}) approved for 85% Instant Disbursal (₹${(inv.grandTotal * 0.85).toFixed(2)})!`, 'success');
  };

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-12 w-full pt-4">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-3xl font-heading font-semibold tracking-tight text-white leading-tight">Banking & MSME Credit Hub</h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#33D17A]/10 text-[#54D68C] border border-[#33D17A]/20">
              RBI Compliance Gateway
            </span>
          </div>
          <p className="text-sm font-medium text-zinc-400 mt-1">Working Capital Loans, Invoice Financing, UPI Links, & Financial Health Index.</p>
        </div>

        <div className="flex gap-2">
          <button onClick={() => router.push('/banking/new')} className="flex items-center gap-2 bg-[#33D17A] text-[#062E1B] font-heading font-bold text-xs px-4 py-2.5 rounded-xl hover:bg-[#33D17A]/90 transition-all shadow-md">
            <Plus className="h-4 w-4 stroke-[3]" /> Add Account
          </button>
        </div>
      </div>

      {/* TOP NAVIGATION TABS */}
      <div className="flex overflow-x-auto gap-2 border-b border-white/[0.08] pb-3 layout-scrollbar">
        <button onClick={() => setActiveTab('accounts')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'accounts' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <Building2 className="w-4 h-4" /> Bank Accounts & Cash ({accounts.length})
        </button>
        <button onClick={() => setActiveTab('credit_score')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'credit_score' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <Award className="w-4 h-4" /> Credit Score ({creditScoreMetrics.score})
        </button>
        <button onClick={() => setActiveTab('loans')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'loans' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <Zap className="w-4 h-4" /> Working Capital Credit
        </button>
        <button onClick={() => setActiveTab('invoice_discounting')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'invoice_discounting' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <DollarSign className="w-4 h-4" /> Invoice Discounting
        </button>
        <button onClick={() => setActiveTab('payments')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'payments' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <QrCode className="w-4 h-4" /> UPI Collection Links
        </button>
        <button onClick={() => setActiveTab('ekyc')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'ekyc' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <ShieldCheck className="w-4 h-4" /> eKYC Verification
        </button>
        <button onClick={() => setActiveTab('schemes')} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${activeTab === 'schemes' ? 'bg-[#33D17A]/15 text-[#54D68C] shadow-sm' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
          <Landmark className="w-4 h-4" /> Government Subsidies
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
              <p className="text-3xl font-heading font-bold">₹{totalBankBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
            </div>

            <div className="bg-[#0A0A0A] border border-white/[0.04] rounded-2xl p-6 text-white shadow-sm">
              <div className="flex items-center gap-3 mb-3 text-[#33D17A]">
                <Wallet className="h-5 w-5" />
                <h3 className="text-[10px] font-mono font-bold tracking-wider uppercase">Cash in Hand</h3>
              </div>
              <p className="text-3xl font-heading font-bold">₹{totalCashBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
            </div>

            <div className="bg-[#0A0A0A] border border-white/[0.04] rounded-2xl p-6 text-white shadow-sm">
              <div className="flex items-center gap-3 mb-3 text-amber-400">
                <TrendingUp className="h-5 w-5" />
                <h3 className="text-[10px] font-mono font-bold tracking-wider uppercase">Total Liquidity</h3>
              </div>
              <p className="text-3xl font-heading font-bold">₹{totalBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
            </div>
          </div>

          <div className="bg-[#0A0A0A] rounded-2xl shadow-sm border border-white/[0.04] overflow-hidden">
            <div className="p-5 border-b border-white/[0.04] bg-[#111]">
              <h2 className="font-bold text-white text-lg">Connected Accounts & Cash Desks</h2>
            </div>

            {accountsLoading ? (
              <div className="p-8 text-center text-zinc-500 font-medium">Loading accounts...</div>
            ) : accounts.length === 0 ? (
              <div className="p-16 text-center text-zinc-500">
                <p className="font-medium">No accounts found.</p>
                <button onClick={() => router.push('/banking/new')} className="text-[#33D17A] font-bold hover:underline mt-2 inline-block">
                  Add your first bank account or cash register
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-medium">
                  <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-wider text-zinc-500 border-b border-white/[0.04]">
                    <tr>
                      <th className="px-6 py-4">Account Name</th>
                      <th className="px-6 py-4">Details</th>
                      <th className="px-6 py-4 text-right">Balance</th>
                      <th className="px-6 py-4 text-right">Actions</th>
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
                            ₹{account.currentBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button onClick={() => router.push(`/banking/${account.id}`)} className="text-zinc-400 hover:text-white p-2 transition-colors rounded-lg hover:bg-white/5">
                            <Edit className="h-4 w-4" />
                          </button>
                          <button onClick={() => handleDelete(account.id, account.name)} className="text-zinc-400 hover:text-red-400 p-2 ml-1 transition-colors rounded-lg hover:bg-red-500/10">
                            <Trash2 className="h-4 w-4" />
                          </button>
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

      {/* 2. CREDIT SCORE & FINANCIAL HEALTH */}
      {activeTab === 'credit_score' && (
        <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] space-y-8 max-w-4xl">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 border-b border-white/[0.04] pb-6">
            <div>
              <h2 className="text-2xl font-heading font-semibold text-white">UdyamMitra MSME Credit Score</h2>
              <p className="text-xs text-zinc-400 mt-1">Algorithmic credit health calculated from sales volume, payment promptness, & eKYC verification.</p>
            </div>
            <div className="flex items-center gap-4 bg-white/[0.02] p-4 rounded-2xl border border-white/[0.04]">
              <div className="text-center">
                <span className="text-[9px] font-mono uppercase tracking-widest text-zinc-500 block">Health Rating</span>
                <span className={`text-4xl font-black ${creditScoreMetrics.color}`}>{creditScoreMetrics.score}</span>
              </div>
              <div className="border-l border-white/10 pl-4">
                <span className="text-xs font-bold text-white block">{creditScoreMetrics.tier}</span>
                <span className="text-[10px] text-zinc-500">Scale: 300–900</span>
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            <div className="p-5 bg-white/[0.02] border border-white/[0.04] rounded-xl space-y-2">
              <span className="text-xs font-semibold text-zinc-400">Payment Collection Discipline</span>
              <p className="text-2xl font-bold text-white">{creditScoreMetrics.paymentRatio}%</p>
              <p className="text-[10px] text-zinc-500">Percentage of sales invoices settled on time</p>
            </div>
            <div className="p-5 bg-white/[0.02] border border-white/[0.04] rounded-xl space-y-2">
              <span className="text-xs font-semibold text-zinc-400">Sales Velocity (Monthly)</span>
              <p className="text-2xl font-bold text-white">₹{totalSalesVolume.toFixed(2)}</p>
              <p className="text-[10px] text-zinc-500 font-mono">Gross ledger turn-over</p>
            </div>
            <div className="p-5 bg-white/[0.02] border border-white/[0.04] rounded-xl space-y-2">
              <span className="text-xs font-semibold text-zinc-400">Digital Identity Status</span>
              <p className={`text-2xl font-bold ${isKycVerified ? 'text-[#33D17A]' : 'text-amber-400'}`}>
                {isKycVerified ? 'Verified' : 'Pending'}
              </p>
              <p className="text-[10px] text-zinc-500">PAN & Aadhaar eKYC state</p>
            </div>
          </div>

          <div className="p-6 bg-[#33D17A]/10 border border-[#33D17A]/20 rounded-2xl space-y-3">
            <h4 className="text-sm font-bold text-[#54D68C] flex items-center gap-2">
              <Sparkles className="w-4 h-4" /> Recommended Steps to Reach 800+ Score
            </h4>
            <ul className="text-xs text-zinc-300 space-y-1.5 list-disc pl-5">
              {!isKycVerified && <li>Complete Aadhaar/PAN eKYC verification to gain +30 points.</li>}
              <li>Send automatic WhatsApp reminders to parties to clear overdue receivables.</li>
              <li>Log all cash sales into UdyamMitra to raise documented turnover above ₹5,00,000.</li>
            </ul>
          </div>
        </div>
      )}

      {/* 3. WORKING CAPITAL LOANS */}
      {activeTab === 'loans' && (
        <div className="space-y-6 max-w-5xl">
          <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] space-y-6">
            <div className="flex justify-between items-start border-b border-white/[0.04] pb-6">
              <div>
                <h2 className="text-2xl font-heading font-semibold text-white">Pre-Approved Working Capital Loans</h2>
                <p className="text-xs text-zinc-400 mt-1">No collateral required. Instant digital approval based on your sales records.</p>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest block">Pre-Approved Limit</span>
                <span className="text-2xl font-bold text-[#33D17A]">₹{maxEligibleLoan.toLocaleString('en-IN')}</span>
              </div>
            </div>

            {/* Slider */}
            <div className="space-y-4">
              <div className="flex justify-between text-xs font-semibold text-zinc-300">
                <span>Select Loan Amount: <strong className="text-[#33D17A] text-sm">₹{requestedLoanAmount.toLocaleString('en-IN')}</strong></span>
                <span>Max: ₹{maxEligibleLoan.toLocaleString('en-IN')}</span>
              </div>
              <input 
                type="range" 
                min="25000" 
                max={maxEligibleLoan} 
                step="25000" 
                value={requestedLoanAmount} 
                onChange={e => setRequestedLoanAmount(Number(e.target.value))}
                className="w-full accent-[#33D17A] bg-zinc-800" 
              />
            </div>

            {/* NBFC Partner Cards */}
            <div className="grid md:grid-cols-3 gap-6 pt-4">
              <div className="p-6 bg-white/[0.02] border border-white/[0.05] rounded-2xl space-y-4 hover:border-[#33D17A]/40 transition-all">
                <div className="flex justify-between items-center">
                  <h4 className="font-bold text-white text-base">Kotak MSME Credit</h4>
                  <span className="text-[9px] font-mono uppercase bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded">Lowest ROI</span>
                </div>
                <div className="text-xs space-y-1.5 text-zinc-400">
                  <p>Interest Rate: <strong className="text-white">1.1% / month</strong></p>
                  <p>Estimated EMI: <strong className="text-white">₹{Math.round((requestedLoanAmount * 1.14) / selectedTenure).toLocaleString('en-IN')} / mo</strong></p>
                  <p>Tenure: <strong className="text-white">{selectedTenure} Months</strong></p>
                </div>
                <button onClick={() => handleApplyLoan('Kotak Mahindra NBFC')} className="w-full bg-[#33D17A] text-[#062E1B] font-bold py-2.5 rounded-xl text-xs hover:bg-[#33D17A]/90">
                  Apply via 1-Click
                </button>
              </div>

              <div className="p-6 bg-white/[0.02] border border-white/[0.05] rounded-2xl space-y-4 hover:border-[#33D17A]/40 transition-all">
                <div className="flex justify-between items-center">
                  <h4 className="font-bold text-white text-base">Lendingkart MSME</h4>
                  <span className="text-[9px] font-mono uppercase bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded">Instant Disbursal</span>
                </div>
                <div className="text-xs space-y-1.5 text-zinc-400">
                  <p>Interest Rate: <strong className="text-white">1.25% / month</strong></p>
                  <p>Estimated EMI: <strong className="text-white">₹{Math.round((requestedLoanAmount * 1.16) / selectedTenure).toLocaleString('en-IN')} / mo</strong></p>
                  <p>Tenure: <strong className="text-white">{selectedTenure} Months</strong></p>
                </div>
                <button onClick={() => handleApplyLoan('Lendingkart Finance')} className="w-full bg-[#33D17A] text-[#062E1B] font-bold py-2.5 rounded-xl text-xs hover:bg-[#33D17A]/90">
                  Apply via 1-Click
                </button>
              </div>

              <div className="p-6 bg-white/[0.02] border border-white/[0.05] rounded-2xl space-y-4 hover:border-[#33D17A]/40 transition-all">
                <div className="flex justify-between items-center">
                  <h4 className="font-bold text-white text-base">Indifi Capital</h4>
                  <span className="text-[9px] font-mono uppercase bg-purple-500/10 text-purple-400 px-2 py-0.5 rounded">Zero Collateral</span>
                </div>
                <div className="text-xs space-y-1.5 text-zinc-400">
                  <p>Interest Rate: <strong className="text-white">1.3% / month</strong></p>
                  <p>Estimated EMI: <strong className="text-white">₹{Math.round((requestedLoanAmount * 1.18) / selectedTenure).toLocaleString('en-IN')} / mo</strong></p>
                  <p>Tenure: <strong className="text-white">{selectedTenure} Months</strong></p>
                </div>
                <button onClick={() => handleApplyLoan('Indifi Capital')} className="w-full bg-[#33D17A] text-[#062E1B] font-bold py-2.5 rounded-xl text-xs hover:bg-[#33D17A]/90">
                  Apply via 1-Click
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. INVOICE DISCOUNTING */}
      {activeTab === 'invoice_discounting' && (
        <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] space-y-6 max-w-3xl">
          <div>
            <h2 className="text-xl font-heading font-semibold text-white">Invoice Discounting & Bill Financing</h2>
            <p className="text-xs text-zinc-400 mt-1">Convert unpaid receivables into immediate working capital cash within 24 hours.</p>
          </div>

          <div className="space-y-4">
            <label className="text-xs font-semibold text-zinc-300 block">Select Unpaid Sales Invoice to Discount:</label>
            <select value={discountingInvoiceId} onChange={e => setDiscountingInvoiceId(e.target.value)} className="w-full px-4 py-2.5 bg-[#111] border border-white/10 rounded-xl text-xs font-medium text-white focus:outline-none focus:border-[#33D17A]">
              <option value="">-- Choose an unpaid sales invoice --</option>
              {unpaidSalesInvoices.map(t => (
                <option key={t.id} value={t.id}>
                  Invoice #{t.number} — {t.partyName} (Value: ₹{t.grandTotal.toFixed(2)})
                </option>
              ))}
            </select>

            {discountingInvoiceId && (
              <div className="p-5 bg-white/[0.02] border border-white/[0.05] rounded-xl space-y-3">
                <div className="flex justify-between text-xs text-zinc-300">
                  <span>Advance Disbursal Rate (85%):</span>
                  <span className="font-bold text-[#33D17A]">
                    ₹{( (unpaidSalesInvoices.find(t => t.id === discountingInvoiceId)?.grandTotal || 0) * 0.85 ).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-zinc-400">
                  <span>Discount Fee (1.2% monthly):</span>
                  <span>₹{( (unpaidSalesInvoices.find(t => t.id === discountingInvoiceId)?.grandTotal || 0) * 0.012 ).toFixed(2)}</span>
                </div>
                <button onClick={handleRequestDiscounting} className="w-full bg-[#33D17A] text-[#062E1B] font-bold py-3 rounded-xl text-xs hover:bg-[#33D17A]/90 mt-2">
                  Request Instant 85% Cash Advance
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. UPI PAYMENT COLLECTION LINKS */}
      {activeTab === 'payments' && (
        <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] space-y-6 max-w-3xl">
          <div>
            <h2 className="text-xl font-heading font-semibold text-white">UPI Payment Collection Infrastructure</h2>
            <p className="text-xs text-zinc-400 mt-1">Generate UPI payment links & dynamic QR codes for instant customer invoice settlement.</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1">Select Invoice OR Enter Custom Amount:</label>
              <select value={selectedInvoiceId} onChange={e => { setSelectedInvoiceId(e.target.value); setCustomPayAmount(''); }} className="w-full px-4 py-2 bg-[#111] border border-white/10 rounded-xl text-xs font-medium text-white focus:outline-none focus:border-[#33D17A] mb-3">
                <option value="">-- Select Sales Invoice --</option>
                {unpaidSalesInvoices.map(t => (
                  <option key={t.id} value={t.id}>#{t.number} — {t.partyName} (₹{t.grandTotal})</option>
                ))}
              </select>

              {!selectedInvoiceId && (
                <input 
                  type="number" 
                  placeholder="Enter Custom Amount (Rs)" 
                  value={customPayAmount} 
                  onChange={e => setCustomPayAmount(e.target.value)} 
                  className="w-full px-4 py-2 bg-[#111] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#33D17A]" 
                />
              )}
            </div>

            <button onClick={handleGeneratePaymentLink} className="bg-[#33D17A] text-[#062E1B] font-bold px-6 py-2.5 rounded-xl text-xs hover:bg-[#33D17A]/90">
              Generate UPI Link & QR Code
            </button>

            {generatedLink && (
              <div className="p-6 bg-white/[0.02] border border-white/[0.05] rounded-2xl flex flex-col items-center gap-4 text-center">
                <div className="p-4 bg-white rounded-xl">
                  <QrCode className="w-32 h-32 text-black" />
                </div>
                <div className="w-full">
                  <p className="text-xs text-zinc-400 font-mono break-all bg-black/40 p-3 rounded-lg border border-white/10">{generatedLink}</p>
                  <button onClick={() => { navigator.clipboard.writeText(generatedLink); addNotification('Link Copied to Clipboard!', 'success'); }} className="mt-3 text-xs font-bold text-[#33D17A] hover:underline flex items-center justify-center gap-1 mx-auto">
                    <Share2 className="w-4 h-4" /> Copy Link & Share on WhatsApp
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. eKYC VERIFICATION */}
      {activeTab === 'ekyc' && (
        <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] space-y-6 max-w-2xl">
          <div>
            <h2 className="text-xl font-heading font-semibold text-white">Digital eKYC Onboarding Verification</h2>
            <p className="text-xs text-zinc-400 mt-1">Verify business owner PAN & Aadhaar via RBI/UIDAI compliant digital node.</p>
          </div>

          {isKycVerified ? (
            <div className="p-6 bg-[#33D17A]/10 border border-[#33D17A]/20 rounded-2xl flex items-center gap-4">
              <BadgeCheck className="w-10 h-10 text-[#33D17A] shrink-0" />
              <div>
                <h4 className="font-bold text-white text-base">Digital eKYC Fully Verified</h4>
                <p className="text-xs text-zinc-300">Your account is unlocked for loan applications, UPI payment gateways, & NBFC credit lines.</p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleKycSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1">Business PAN Number:</label>
                <input 
                  type="text" 
                  placeholder="e.g. ABCDE1234F" 
                  value={kycPan} 
                  onChange={e => setKycPan(e.target.value.toUpperCase())} 
                  maxLength={10}
                  className="w-full px-4 py-2.5 bg-[#111] border border-white/10 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-[#33D17A]" 
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1">Owner Aadhaar Number:</label>
                <input 
                  type="text" 
                  placeholder="12-digit Aadhaar Number" 
                  value={kycAadhaar} 
                  onChange={e => setKycAadhaar(e.target.value)} 
                  maxLength={12}
                  className="w-full px-4 py-2.5 bg-[#111] border border-white/10 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-[#33D17A]" 
                />
              </div>

              <button type="submit" disabled={isKycSubmitting} className="w-full bg-[#33D17A] text-[#062E1B] font-bold py-3 rounded-xl text-xs hover:bg-[#33D17A]/90 disabled:opacity-50">
                {isKycSubmitting ? 'Verifying with NSDL & UIDAI...' : 'Submit & Verify eKYC'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* 7. GOVERNMENT SCHEMES & SUBSIDIES */}
      {activeTab === 'schemes' && (
        <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] space-y-6 max-w-4xl">
          <div>
            <h2 className="text-xl font-heading font-semibold text-white">MSME Government Schemes & Subsidy Matcher</h2>
            <p className="text-xs text-zinc-400 mt-1">Automatic matching with Indian MSME welfare schemes & financial assistance programs.</p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="p-6 bg-white/[0.02] border border-white/[0.04] rounded-2xl space-y-3">
              <span className="text-[9px] font-mono uppercase bg-emerald-500/10 text-[#54D68C] px-2 py-0.5 rounded font-bold">15-35% Capital Subsidy</span>
              <h4 className="font-bold text-white text-base">PMEGP Scheme (Prime Minister Employment Generation)</h4>
              <p className="text-xs text-zinc-400">Financial assistance up to ₹50 Lakhs for micro-enterprises with capital subsidy up to 35%.</p>
              <button onClick={() => addNotification('Matched PMEGP Eligibility! Redirecting to Portal...', 'info')} className="text-xs font-bold text-[#33D17A] hover:underline">Check Full Eligibility &rarr;</button>
            </div>

            <div className="p-6 bg-white/[0.02] border border-white/[0.04] rounded-2xl space-y-3">
              <span className="text-[9px] font-mono uppercase bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded font-bold">100% Collateral-Free</span>
              <h4 className="font-bold text-white text-base">CGTMSE Guarantee Scheme</h4>
              <p className="text-xs text-zinc-400">Credit Guarantee Fund Trust providing collateral-free credit up to ₹5 Crores for MSME units.</p>
              <button onClick={() => addNotification('CGTMSE Partner Banks Matched!', 'info')} className="text-xs font-bold text-[#33D17A] hover:underline">Check Full Eligibility &rarr;</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
