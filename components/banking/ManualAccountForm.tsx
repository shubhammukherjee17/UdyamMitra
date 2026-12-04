'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { ArrowLeft, Save } from 'lucide-react';
import { AccountChangeError, maxManualBalance, validateAccount, type AccountFields, type BankAccount } from '@/lib/banking/accounts';
import { workspaceRevision } from '@/lib/workspace/revision';
import { useBankStore } from '@/store/useBankStore';

const fieldClass = 'w-full rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-white';
const labelClass = 'grid gap-2 text-sm font-medium text-zinc-300';

export function ManualAccountForm({ account }: { account?: BankAccount }) {
  const router = useRouter();
  const addAccount = useBankStore(state => state.addAccount);
  const updateAccount = useBankStore(state => state.updateAccount);
  const [original] = useState(account);
  const pending = useRef<{ key: string; id: string } | undefined>(undefined);
  const [error, setError] = useState('');
  const { register, handleSubmit, control, formState: { isSubmitting } } = useForm<AccountFields>({
    defaultValues: {
      type: account?.type ?? 'bank', name: account?.name ?? '', accountNumber: account?.accountNumber ?? '',
      ifscCode: account?.ifscCode ?? '', openingBalance: account?.openingBalance ?? 0, currentBalance: account?.currentBalance ?? 0,
    },
  });
  const bank = useWatch({ control, name: 'type' }) === 'bank';

  async function save(fields: AccountFields) {
    setError('');
    let input: AccountFields;
    try {
      input = validateAccount(account ? fields : { ...fields, currentBalance: fields.openingBalance });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Check the account details.');
      return;
    }
    const isCurrent = workspaceRevision.capture();
    try {
      if (original) await updateAccount(original, input);
      else {
        const key = JSON.stringify(input);
        if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
        await addAccount(pending.current.id, input);
      }
      if (isCurrent()) router.push('/banking');
    } catch (error) {
      if (isCurrent()) setError(error instanceof AccountChangeError
        ? error.message : 'The account could not be saved. Check your connection and access, then try again.');
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24">
      <header className="flex items-center gap-4">
        <Link href="/banking" aria-label="Back to banking" className="rounded-xl border border-white/10 p-2 text-zinc-300"><ArrowLeft className="h-5 w-5" /></Link>
        <h1 className="text-2xl font-semibold text-white">{account ? 'Edit account' : 'Add new account'}</h1>
      </header>
      <form onSubmit={event => void handleSubmit(save)(event)} className="space-y-5 rounded-2xl border border-zinc-800 bg-[#141414] p-5 sm:p-8">
        {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
        <fieldset disabled={isSubmitting} className="grid gap-5 md:grid-cols-2">
          <label className={labelClass}>Account type
            <select {...register('type')} className={fieldClass}>
              <option value="bank">Bank account</option>
              {!account?.hasStatements && <option value="cash">Cash register</option>}
            </select>
          </label>
          <label className={labelClass}>Account name
            <input {...register('name')} required maxLength={100} className={fieldClass} />
          </label>
          {bank && <>
            <label className={labelClass}>Account reference (optional)
              <input {...register('accountNumber')} maxLength={40} className={fieldClass} />
            </label>
            <label className={labelClass}>IFSC (optional)
              <input {...register('ifscCode')} maxLength={20} className={fieldClass} />
            </label>
          </>}
          <label className={labelClass}>Opening balance (₹)
            <input {...register('openingBalance', { valueAsNumber: true })} type="number" required step="0.01"
              min={-maxManualBalance} max={maxManualBalance} className={fieldClass} />
          </label>
          {account && <label className={labelClass}>Current balance (₹)
            <input {...register('currentBalance', { valueAsNumber: true })} type="number" required step="0.01"
              min={-maxManualBalance} max={maxManualBalance} className={fieldClass} />
          </label>}
        </fieldset>
        <p className="text-sm text-zinc-400">{account
          ? 'Banking and the balance sheet use the current balance. The opening balance records the starting amount.'
          : 'The opening balance becomes the first current balance. You can update the current balance from Banking.'}</p>
        <div className="flex flex-wrap justify-end gap-3">
          <Link href="/banking" className="rounded-xl border border-zinc-700 px-4 py-3 text-sm text-zinc-300">Cancel</Link>
          <button type="submit" disabled={isSubmitting} className="flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-black disabled:opacity-50">
            <Save className="h-4 w-4" />{isSubmitting ? 'Saving…' : account ? 'Update account' : 'Save account'}
          </button>
        </div>
      </form>
    </div>
  );
}
