'use client';

import { useState, useMemo } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { useClinicStore } from '@/store/useClinicStore';
import { usePermission } from '@/hooks/useAuth';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { RecordExpenseModal } from '@/components/clinic/RecordExpenseModal';

const COLORS = ['#54D68C', '#FFB871', '#AEC6FF', '#FFB4AB', '#FFDCB8', '#9A9C97', '#D9E5FF'];

export default function ClinicExpensesPage() {
  const canEdit = usePermission('clinic', 'edit');
  const { expenses, deleteExpense } = useClinicStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function removeExpense(id: string) {
    setSaveError('');
    setDeletingId(id);
    try {
      await deleteExpense(id);
    } catch {
      setSaveError('Could not delete the expense. Try again.');
    } finally {
      setDeletingId(null);
    }
  }

  // Category totals
  const categoryTotals = useMemo(() => {
    const cats: Record<string, number> = {};
    expenses.forEach((e) => {
      cats[e.category] = (cats[e.category] || 0) + e.amount;
    });
    return Object.entries(cats).map(([name, value], idx) => ({
      name,
      value,
      color: COLORS[idx % COLORS.length]
    }));
  }, [expenses]);

  const totalExpenseAmount = useMemo(() => {
    return expenses.reduce((sum, e) => sum + e.amount, 0);
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      const matchSearch =
        !searchQuery.trim() ||
        e.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
        e.paidTo.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (e.receiptNumber && e.receiptNumber.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchCat = selectedCategory === 'all' || e.category === selectedCategory;

      return matchSearch && matchCat;
    });
  }, [expenses, searchQuery, selectedCategory]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav />
      {saveError && <p role="alert" className="text-red-400">{saveError}</p>}

      {/* Top Header & Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="font-heading font-bold text-lg text-white">Clinic Operational Expenses</h2>
              <p className="text-xs text-[#9A9C97]">Track supply purchases, doctor payouts, staff salaries & utilities</p>
            </div>
            <button
              disabled={!canEdit}
              onClick={() => setIsExpenseModalOpen(true)}
              className="flex items-center gap-1.5 bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs px-4 py-2 rounded-full transition-all shadow-md"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Record Expense</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-6 pt-4 border-t border-white/5">
            <div className="p-3 rounded-xl bg-black/30 border border-white/5">
              <span className="text-[10px] text-[#9A9C97] block">Total Expenditures</span>
              <strong className="font-mono text-white text-lg">
                ₹{totalExpenseAmount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-black/30 border border-white/5">
              <span className="text-[10px] text-[#9A9C97] block">Expense Entries</span>
              <strong className="font-mono text-white text-lg">{expenses.length}</strong>
            </div>
            <div className="p-3 rounded-xl bg-black/30 border border-white/5 col-span-2 sm:col-span-1">
              <span className="text-[10px] text-[#9A9C97] block">Active Categories</span>
              <strong className="font-mono text-[#54D68C] text-lg">{categoryTotals.length}</strong>
            </div>
          </div>
        </div>

        {/* Category Pie Chart */}
        <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md flex flex-col justify-between">
          <h3 className="font-heading font-bold text-xs uppercase text-[#9A9C97]">Category Share</h3>
          <div className="h-36 w-full my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryTotals}
                  cx="50%"
                  cy="50%"
                  innerRadius={35}
                  outerRadius={55}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {categoryTotals.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: '#141613', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', fontSize: '11px' }}
                  formatter={(val) => [`₹${Number(val).toFixed(2)}`, 'Spent']}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-2 text-[10px] text-[#9A9C97]">
            {categoryTotals.slice(0, 3).map((c) => (
              <span key={c.name} className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
                <span>{c.name}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Expenses Table */}
      <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#9A9C97] absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search category, payee, or receipt number..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-[#75777F] focus:outline-none focus:border-[#54D68C]"
            />
          </div>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="bg-[#111310] border border-white/10 text-white rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#54D68C]"
          >
            <option value="all">All Categories</option>
            {categoryTotals.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                <th className="py-3 px-3 font-semibold">Date</th>
                <th className="py-3 px-3 font-semibold">Category</th>
                <th className="py-3 px-3 font-semibold">Paid To / Payee</th>
                <th className="py-3 px-3 font-semibold">Payment Mode</th>
                <th className="py-3 px-3 font-semibold">Receipt / Ref</th>
                <th className="py-3 px-3 font-semibold text-right">Amount (₹)</th>
                <th className="py-3 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-xs text-[#9A9C97]">
                    No expense records found matching filter
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-3 text-[#9A9C97]">
                      {new Date(exp.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white/5 border border-white/10 text-white">
                        {exp.category}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-medium text-white">{exp.paidTo}</td>
                    <td className="py-3 px-3 text-[#9A9C97]">{exp.paymentMethod}</td>
                    <td className="py-3 px-3 font-mono text-[#9A9C97]">{exp.receiptNumber || '—'}</td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-red-400">
                      ₹{exp.amount.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={() => void removeExpense(exp.id)}
                        disabled={!canEdit || deletingId !== null}
                        className="text-[#9A9C97] hover:text-red-400 p-1 hover:bg-red-500/10 rounded transition-colors"
                        title="Delete Entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isExpenseModalOpen && <RecordExpenseModal isOpen onClose={() => setIsExpenseModalOpen(false)} />}
    </div>
  );
}
