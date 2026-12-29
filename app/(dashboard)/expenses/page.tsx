'use client';

import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useExpenseStore } from '@/store/useExpenseStore';
import NumberFlow from '@number-flow/react';
import { Plus, Search, IndianRupee, Trash2, X, Save } from 'lucide-react';
import { format, isSameMonth } from 'date-fns';
import { useForm, useWatch } from 'react-hook-form';
import { useNotificationStore } from '@/store/useNotificationStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { usePermission } from '@/hooks/useAuth';
import { isInventoryLossCategory, type RecordExpense } from '@/lib/expenses/request';
import { itemDisplayName } from '@/lib/inventory/catalog';
import { workspaceRevision } from '@/lib/workspace/revision';
import { moneyPaise } from '@/lib/parties/ledger';
import { ExpenseReceiptActions } from '@/components/expenses/ExpenseReceiptActions';
import { approvalsFetch, requestedApproval } from '@/lib/approvals/client';

type ExpenseFormData = {
  amount: number;
  categoryId: string;
  date: string;
  paymentMethod: NonNullable<RecordExpense['paymentMethod']>;
  notes: string;
  isInventoryLoss: boolean;
  lostItemId: string;
  lostGodownId: string;
  lostQuantity: number;
};

export default function ExpensesPage() {
  const addNotification = useNotificationStore((state) => state.addNotification);
  const { expenses, categories, businessId, isLoading, fetchData, addExpense, removeExpenses } = useExpenseStore();
  const { items, godowns } = useMasterDataStore();
  const canEdit = usePermission('expenses', 'edit');
  const canEditInventory = usePermission('inventory', 'edit');
  const [searchTerm, setSearchTerm] = useState('');
  const searchParams = useSearchParams();
  const [isSlideOverOpen, setIsSlideOverOpen] = useState(canEdit && searchParams.get('new') === '1');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expenseError, setExpenseError] = useState('');
  const submitting = useRef(false);
  const requestId = useRef<string | null>(null);

  useEffect(() => {
    void fetchData(true);
  }, [fetchData]);

  const filteredExpenses = expenses.filter(e => 
    e.categoryName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    e.notes?.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const { register, handleSubmit, reset, control, setValue } = useForm<ExpenseFormData>({
    defaultValues: {
      amount: 0,
      categoryId: '',
      date: format(new Date(), 'yyyy-MM-dd'),
      paymentMethod: 'cash',
      notes: '',
      isInventoryLoss: false,
      lostItemId: '',
      lostGodownId: '',
      lostQuantity: 1
    }
  });

  const watchIsInventoryLoss = useWatch({ control, name: 'isInventoryLoss' });
  const watchLostItemId = useWatch({ control, name: 'lostItemId' });
  const watchLostQuantity = useWatch({ control, name: 'lostQuantity' });

  // Auto-calculate amount for inventory loss
  useEffect(() => {
    if (watchIsInventoryLoss) {
      const price = items.find(i => i.id === watchLostItemId)?.purchasePrice ?? 0;
      setValue('amount', moneyPaise(price * watchLostQuantity) / 100);
    }
  }, [watchIsInventoryLoss, watchLostItemId, watchLostQuantity, items, setValue]);

  const onSubmit = async (data: ExpenseFormData, event?: React.BaseSyntheticEvent) => {
    if (!canEdit || submitting.current) return;
    submitting.current = true;
    const isCurrent = workspaceRevision.capture();
    setIsSubmitting(true);
    setExpenseError('');
    try {
      const categoryId = data.isInventoryLoss
        ? categories.find(row => isInventoryLossCategory(row.name))?.id
        : data.categoryId;
      if (!categoryId) throw new Error('Choose an expense category or reload the page to initialize categories.');
      const details = data.isInventoryLoss
        ? { loss: { itemId: data.lostItemId, godownId: data.lostGodownId, quantity: data.lostQuantity } }
        : { amount: data.amount, paymentMethod: data.paymentMethod };
      requestId.current ??= crypto.randomUUID();
      const input = { categoryId, date: data.date, notes: data.notes, ...details };
      const requesting = requestedApproval(event);
      if (requesting && !businessId) throw new Error('Choose a workspace before requesting approval.');
      const saved = requesting && businessId
        ? await approvalsFetch({ action: 'submit', kind: 'expenses', input: { ...input, action: 'record', businessId, requestId: requestId.current } })
        : await addExpense(input, requestId.current);
      if (!saved || !isCurrent()) return;
      requestId.current = null;
      addNotification(requesting ? 'Expense sent for approval.' : 'Expense added successfully', 'success');
      reset();
      setIsSlideOverOpen(false);
    } catch (error) {
      if (isCurrent()) setExpenseError(error instanceof Error ? error.message : 'Failed to add expense.');
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  const handleRemove = async (ids: string[], all: boolean) => {
    if (!canEdit || submitting.current || !ids.length ||
      !confirm(all ? 'Remove all expenses? This action cannot be undone.' : 'Remove this expense?')) return;
    submitting.current = true;
    const isCurrent = workspaceRevision.capture();
    setIsSubmitting(true);
    setExpenseError('');
    try {
      if (await removeExpenses(ids) && isCurrent()) addNotification(all ? 'All expenses removed' : 'Expense removed', 'success');
    } catch (error) {
      if (isCurrent()) setExpenseError(error instanceof Error ? error.message : 'Failed to remove expenses.');
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-12 w-full pt-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-heading font-semibold tracking-tight text-white leading-tight">Expenses</h1>
          <p className="text-sm font-medium text-zinc-400 mt-1">Track business expenses for Profit & Loss calculation.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/approvals" className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/5">Approvals</Link>
          <Link href="/expenses/recurring" className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/5">Recurring Expenses</Link>
          {canEdit && expenses.length > 0 && (canEditInventory || !expenses.some(row => row.isInventoryLoss)) && (
            <button
              onClick={() => handleRemove(expenses.map(row => row.id), true)}
              disabled={isSubmitting}
              className="flex items-center gap-2 bg-red-500/10 text-red-400 border border-red-500/20 font-heading font-semibold px-4 py-2.5 rounded-xl hover:bg-red-500/20 transition-all active:scale-[0.98] shadow-sm disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4 stroke-[2.5]" /> Clear All Expenses
            </button>
          )}
          {canEdit && <button
            onClick={() => setIsSlideOverOpen(true)}
            className="flex items-center gap-2 bg-brand-primary text-black font-heading font-semibold px-4 py-2.5 rounded-xl hover:bg-brand-primary/90 transition-all active:scale-[0.98] shadow-sm"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" /> Add Expense
          </button>}
        </div>
      </div>

      {!isSlideOverOpen && expenseError && <p role="alert" className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300">{expenseError}</p>}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#0A0A0A] border border-white/[0.04] rounded-2xl p-6 relative overflow-hidden flex items-center gap-5 hover:bg-white/[0.02] transition-colors shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-500 flex flex-shrink-0 items-center justify-center">
            <IndianRupee className="h-5 w-5 stroke-[2]" />
          </div>
          <div>
            <p className="text-[9px] font-mono font-semibold tracking-[0.2em] text-zinc-500 uppercase">Total Expenses (MTD)</p>
            <p className="text-2xl font-semibold text-white mt-1 flex items-center">
              <span>₹</span><NumberFlow value={expenses.filter(row => isSameMonth(new Date(row.date), new Date())).reduce((sum, e) => sum + e.amount, 0)} format={{ maximumFractionDigits: 2 }} />
            </p>
          </div>
        </div>
      </div>

      {/* Main Table Container */}
      <div className="bg-[#0A0A0A] rounded-2xl shadow-sm border border-white/[0.04] overflow-hidden">
        {/* Search Header */}
        <div className="p-5 border-b border-white/[0.04] flex items-center gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 h-4 w-4" />
            <input
              type="text"
              placeholder="Search expenses by category or notes..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-11 pr-4 py-2.5 bg-white/[0.02] border border-white/[0.04] rounded-full text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-primary/50 transition-all font-medium placeholder:text-zinc-500"
            />
          </div>
        </div>

        {canEdit && process.env.NEXT_PUBLIC_RECEIPT_UPLOADS_ENABLED === 'false' && (
          <p className="px-6 py-3 text-sm text-zinc-400">
            Receipt uploads are unavailable. You can still record expenses without attachments.
          </p>
        )}
        {/* Content */}
        {isLoading && !expenses.length ? (
          <div className="p-8 text-center text-zinc-500 font-medium">Loading expenses...</div>
        ) : filteredExpenses.length === 0 ? (
          <div className="p-16 text-center text-zinc-500">
            <p className="font-medium mb-3">No expenses found.</p>
            {canEdit && <button onClick={() => setIsSlideOverOpen(true)} className="text-brand-primary font-semibold hover:text-brand-primary/80 transition-colors inline-block text-sm">
              Add your first expense
            </button>}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-medium">
              <thead className="bg-transparent text-[9px] uppercase font-mono font-semibold tracking-[0.2em] text-zinc-500 border-b border-white/[0.04]">
                <tr>
                  <th className="px-6 py-4">Date</th>
                  <th className="px-6 py-4">Category</th>
                  <th className="px-6 py-4">Payment Method</th>
                  <th className="px-6 py-4">Notes</th>
                  <th scope="col" className="px-6 py-4">Receipt</th>
                  <th className="px-6 py-4 text-right">Amount</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredExpenses.map((expense) => (
                  <tr key={expense.id} className="hover:bg-white/[0.02] transition-colors group">
                    <td className="px-6 py-4 text-zinc-400 text-sm">
                      {format(new Date(expense.date), 'dd MMM yyyy')}
                    </td>
                    <td className="px-6 py-4 text-white font-semibold text-sm">
                      {expense.categoryName}
                      {expense.isInventoryLoss && (
                        <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/10 text-red-500 border border-red-500/20 uppercase tracking-wider">
                          Inventory Loss
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-zinc-400 text-sm capitalize">
                      {expense.isInventoryLoss ? 'Non-cash' : expense.paymentMethod}
                    </td>
                    <td className="px-6 py-4 text-zinc-400 text-sm max-w-xs truncate">
                      {expense.isInventoryLoss ? `Lost: ${expense.lostQuantity} × ${expense.lostItemName}${expense.lostGodownId === null ? ' (Global pool)' : expense.lostGodownId ? ` (${godowns.find(row => row.id === expense.lostGodownId)?.name ?? 'Godown'})` : ''}` : (expense.notes || '-')}
                    </td>
                    <td className="px-6 py-4">
                      {businessId && <ExpenseReceiptActions expense={expense} businessId={businessId} canEdit={canEdit} refresh={fetchData} />}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="text-white font-semibold text-sm">₹{expense.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-1">
                        {canEdit && (!expense.isInventoryLoss || canEditInventory) && <button
                          aria-label={`Remove ${expense.categoryName} expense`}
                          disabled={isSubmitting}
                          onClick={() => handleRemove([expense.id], false)}
                          className="text-slate-500 hover:text-red-500 p-2 transition-colors rounded-lg hover:bg-red-500/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Slide-over Form */}
      {isSlideOverOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity" onClick={() => setIsSlideOverOpen(false)} />
          <div className="fixed inset-y-0 right-0 max-w-md w-full flex">
            <div className="w-full bg-[#0a0a0a] border-l border-white/10 shadow-2xl flex flex-col">
              <div className="flex items-center justify-between p-6 border-b border-white/10">
                <h2 className="text-xl font-bold text-white">Add Expense</h2>
                <button onClick={() => setIsSlideOverOpen(false)} className="text-slate-400 hover:text-white p-2">
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-6">
                <form id="expense-form" onSubmit={handleSubmit(onSubmit, () => setExpenseError('Complete the required expense fields.'))} className="space-y-6">
                  {expenseError && <p role="alert" className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300">{expenseError}</p>}
                  {/* Inventory Loss Toggle */}
                  {canEditInventory && <div className="flex items-center justify-between p-4 bg-red-500/5 border border-red-500/20 rounded-xl">
                    <div>
                      <h3 className="text-sm font-bold text-white">Log Inventory Loss</h3>
                      <p className="text-xs text-zinc-400 mt-0.5">Record damaged, expired, or lost stock.</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input type="checkbox" aria-label="Log Inventory Loss" className="sr-only peer" {...register("isInventoryLoss")} />
                      <div className="w-11 h-6 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-red-500"></div>
                    </label>
                  </div>}

                  {watchIsInventoryLoss && (
                    <div className="space-y-4 p-4 bg-white/5 border border-white/10 rounded-xl">
                      <div className="space-y-2">
                        <label htmlFor="lost-godown" className="text-xs font-bold tracking-wider text-slate-400 uppercase">Stock location</label>
                        <select id="lost-godown" {...register('lostGodownId')} className="w-full px-4 py-3 bg-[#111] border border-white/10 rounded-xl text-white">
                          <option value="">Global pool</option>
                          {godowns.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Lost Item *</label>
                        <select
                          {...register("lostItemId", { required: watchIsInventoryLoss })}
                          className="w-full px-4 py-3 bg-[#111] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium"
                        >
                          <option value="">Select Item</option>
                          {items.filter(i => i.type === 'product').map(i => (
                            <option key={i.id} value={i.id}>{itemDisplayName(i)} (Stock: {i.currentStock})</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Quantity Lost *</label>
                        <input
                          type="number" step="0.000001" min="0.000001"
                          {...register("lostQuantity", { required: watchIsInventoryLoss, valueAsNumber: true, min: 0.000001 })}
                          className="w-full px-4 py-3 bg-[#111] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium"
                        />
                      </div>
                    </div>
                  )}

                  {!watchIsInventoryLoss && (
                    <div className="space-y-2">
                      <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Category *</label>
                      <select
                        {...register("categoryId", { required: !watchIsInventoryLoss })}
                        className="w-full px-4 py-3 bg-[#111] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium"
                      >
                        <option value="">Select Category</option>
                        {categories.filter(c => !isInventoryLossCategory(c.name)).map(c => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Amount (₹) *</label>
                    <input
                      type="number" step="0.01" min="0"
                      readOnly={watchIsInventoryLoss}
                      {...register("amount", { required: true, valueAsNumber: true, min: watchIsInventoryLoss ? 0 : 0.01 })}
                      className={`w-full px-4 py-3 text-xl font-bold ${watchIsInventoryLoss ? 'text-zinc-500 bg-zinc-900 cursor-not-allowed' : 'text-emerald-400 bg-[#111]'} border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-slate-700`}
                      placeholder="0.00"
                    />
                    {watchIsInventoryLoss && <p className="text-[10px] text-zinc-500">Auto-calculated based on item purchase price.</p>}
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Date *</label>
                    <input
                      type="date"
                      {...register("date", { required: true })}
                      className="w-full px-4 py-3 bg-[#111] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium [color-scheme:dark]"
                    />
                  </div>

                  {!watchIsInventoryLoss && <div className="space-y-2">
                    <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Payment Method</label>
                    <select
                      {...register("paymentMethod")}
                      className="w-full px-4 py-3 bg-[#111] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium"
                    >
                      <option value="cash">Cash</option>
                      <option value="bank">Bank Transfer</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                    </select>
                  </div>}

                  <div className="space-y-2">
                    <label className="text-xs font-bold tracking-wider text-slate-400 uppercase">Notes</label>
                    <textarea
                      {...register("notes")}
                      rows={2}
                      className="w-full px-4 py-3 bg-[#111] border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-slate-600 resize-none"
                      placeholder="Optional details..."
                    />
                  </div>

                </form>
              </div>

              <div className="space-y-2 p-6 border-t border-white/10 bg-[#0a0a0a]">
                <button
                  type="submit"
                  form="expense-form"
                  disabled={isSubmitting}
                  className="w-full py-3 flex items-center justify-center gap-2 text-sm font-bold text-zinc-950 bg-emerald-500 rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all shadow-sm"
                >
                  <Save className="h-4 w-4" />
                  {isSubmitting ? 'Saving...' : 'Save Expense'}
                </button>
                <button type="submit" form="expense-form" value="request-approval" disabled={isSubmitting}
                  className="w-full rounded-xl border border-zinc-700 py-3 text-sm font-semibold text-white disabled:opacity-50">
                  Request approval
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
