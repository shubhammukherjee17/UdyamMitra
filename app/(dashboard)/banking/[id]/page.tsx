'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ManualAccountForm } from '@/components/banking/ManualAccountForm';
import { useBankStore } from '@/store/useBankStore';

export default function EditBankAccountPage() {
  const { id } = useParams<{ id: string }>();
  const { accounts, accountsReady, isLoading, fetchAccounts } = useBankStore();
  const account = accounts.find(row => row.id === id);
  if (account) return <ManualAccountForm key={account.id} account={account} />;
  if (isLoading) return <p role="status" className="p-8 text-zinc-400">Loading account…</p>;
  return (
    <div className="space-y-3 p-8 text-zinc-300">
      <p role="alert">{accountsReady ? 'This account could not be found.' : 'Accounts could not be loaded.'}</p>
      {!accountsReady && <button type="button" onClick={() => void fetchAccounts()} className="mr-4 text-emerald-300 underline">Try again</button>}
      <Link href="/banking" className="text-emerald-300 underline">Back to banking</Link>
    </div>
  );
}
