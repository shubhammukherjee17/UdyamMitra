'use client';

import { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { useBankStore, BankAccount } from '@/store/useBankStore';
import { useNotificationStore } from '@/store/useNotificationStore';
import { ArrowLeft, Save } from 'lucide-react';

export default function EditBankAccountPage() {
  const router = useRouter();
  const params = useParams();
  const { accounts, updateAccount, isLoading } = useBankStore();
  const { addNotification } = useNotificationStore();
  const [initLoading, setInitLoading] = useState(true);

  const accountId = params.id as string;

  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm<Omit<BankAccount, 'id' | 'currentBalance'>>({
    defaultValues: {
      type: 'bank',
      name: '',
      accountNumber: '',
      ifscCode: '',
      openingBalance: 0
    }
  });

  useEffect(() => {
    if (!isLoading) {
      const account = accounts.find(a => a.id === accountId);
      if (account) {
        reset(account);
        Promise.resolve().then(() => {
          setInitLoading(false);
        });
      } else {
        addNotification("Account not found", "error");
        router.push('/banking');
      }
    }
  }, [isLoading, accounts, accountId, reset, router, addNotification]);

  const onSubmit = async (data: Omit<BankAccount, 'id' | 'currentBalance'>) => {
    try {
      await updateAccount(accountId, data);
      addNotification('Account updated successfully', 'success');
      router.push('/banking');
    } catch (error) {
      console.error("Error saving account:", error);
      addNotification("Failed to update account.", 'error');
    }
  };

  if (initLoading) {
    return <div className="p-8 text-center text-slate-500 font-medium">Loading account...</div>;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-24">
      <div className="flex items-center gap-4">
        <button
          onClick={() => router.back()}
          className="p-2 border border-white/5 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white rounded-xl transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Edit Account</h1>
        </div>
      </div>

      <form id="acct-form" onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <div className="bg-[#141414] p-6 sm:p-8 rounded-2xl shadow-sm border border-zinc-800 relative">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative z-10">
            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Account Type <span className="text-red-400">*</span></label>
              <select 
                {...register("type", { required: true })}
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium"
              >
                <option value="bank">Bank Account</option>
                <option value="cash">Cash Register</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Account Name <span className="text-red-400">*</span></label>
              <input 
                {...register("name", { required: true })}
                placeholder="e.g. HDFC Current A/C"
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600"
              />
            </div>
            
            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Account Number</label>
              <input 
                {...register("accountNumber")}
                placeholder="e.g. 5010023XXXX"
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600"
              />
              <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider mt-1">Required only for Banks</p>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">IFSC Code</label>
              <input 
                {...register("ifscCode")}
                placeholder="e.g. HDFC0001234"
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600 uppercase"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Opening Balance</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 font-bold">₹</span>
                <input 
                  type="number"
                  step="0.01"
                  {...register("openingBalance", { valueAsNumber: true })}
                  placeholder="0.00"
                  className="w-full pl-10 pr-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="fixed bottom-0 left-0 right-0 lg:left-64 bg-[#0a0a0a]/90 backdrop-blur-md border-t border-zinc-800/80 p-4 flex justify-end shadow-lg z-40">
          <div className="flex gap-4 max-w-4xl mx-auto w-full justify-end px-4">
            <button
              type="button"
              onClick={() => router.back()}
              className="px-6 py-2.5 text-sm font-semibold text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-xl hover:bg-zinc-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 flex items-center gap-2 text-sm font-semibold text-zinc-950 bg-emerald-500 rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-sm"
            >
              <Save className="h-4 w-4" />
              {isSubmitting ? 'Saving...' : 'Update Account'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
