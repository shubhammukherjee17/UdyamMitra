'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { receiptAccept, receiptMaxBytes } from '@/lib/expenses/receipt';
import { auth } from '@/lib/firebase/config';
import { workspaceRevision } from '@/lib/workspace/revision';
import type { Expense } from '@/types';

type Props = {
  expense: Expense;
  businessId: string;
  canEdit: boolean;
  refresh: () => Promise<void>;
};

export function ExpenseReceiptActions({ expense, businessId, canEdit, refresh }: Props) {
  const attachment = expense.receiptAttachment;
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function request(method: 'GET' | 'PUT' | 'DELETE', file?: File) {
    if (busy.current) return;
    const user = auth.currentUser;
    if (!user) return;
    const current = workspaceRevision.capture();
    const isCurrent = () => current() && auth.currentUser === user;
    const query = new URLSearchParams({ businessId, expenseId: expense.id });
    if (method !== 'PUT' && attachment) query.set('receiptId', attachment.id);
    busy.current = true;
    setPending(true);
    setError('');
    setStatus('');
    try {
      const token = await user.getIdToken();
      if (!isCurrent()) return;
      const response = await fetch(`/api/expenses/receipt?${query}`, {
        method, body: file,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(file ? { 'X-Receipt-Name': encodeURIComponent(file.name), 'Content-Type': file.type || 'application/octet-stream' } : {}),
        },
      });
      if (!isCurrent()) return;
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error || 'Could not complete the receipt request. Try again.');
      }
      if (method === 'GET' && attachment) {
        const blob = await response.blob();
        if (!isCurrent()) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = attachment.name;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        await refresh();
        if (isCurrent()) setStatus(method === 'PUT' ? 'Receipt attached.' : 'Receipt removed.');
      }
    } catch (failure) {
      if (!isCurrent()) return;
      if (method !== 'GET') await refresh();
      if (isCurrent()) setError(failure instanceof Error ? failure.message : 'Could not complete the receipt request.');
    } finally {
      busy.current = false;
      if (isCurrent()) setPending(false);
    }
  }

  function changeFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.size || file.size > receiptMaxBytes) {
      setError('Choose a receipt between 1 byte and 4 MB.');
      return;
    }
    void request('PUT', file);
  }

  return (
    <div className="min-w-40 space-y-1 text-xs">
      {attachment?.state === 'ready' && (
        <>
          <p className="max-w-56 truncate text-zinc-300" title={attachment.name}>{attachment.name}</p>
          <button type="button" disabled={pending} onClick={() => void request('GET')} className="text-emerald-400 hover:underline disabled:opacity-50">Download receipt</button>
        </>
      )}
      {attachment?.state === 'pending' && <p className="text-zinc-400">Upload incomplete.</p>}
      {attachment?.state === 'deleting' && <p className="text-zinc-400">Removal incomplete. Retry removal to finish.</p>}
      {canEdit && process.env.NEXT_PUBLIC_RECEIPT_UPLOADS_ENABLED !== 'false' && attachment?.state !== 'ready' && attachment?.state !== 'deleting' && (
        <label className="relative inline-flex cursor-pointer rounded-md bg-white/5 px-2 py-1 text-emerald-400 focus-within:ring-2 focus-within:ring-emerald-400">
          {attachment ? 'Retry receipt upload' : 'Attach receipt'}
          <input type="file" accept={receiptAccept + ',.pdf,.jpg,.jpeg,.png'} disabled={pending} onChange={changeFile}
            className="absolute inset-0 w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" />
        </label>
      )}
      {canEdit && attachment && (
        <button type="button" disabled={pending} className="block text-red-300 hover:underline disabled:opacity-50"
          onClick={() => { if (confirm('Remove this receipt attachment?')) void request('DELETE'); }}>
          Remove receipt
        </button>
      )}
      {!attachment && !canEdit && <span className="text-zinc-400">No receipt</span>}
      {pending && <p role="status">Working on receipt…</p>}
      {status && <p role="status" className="text-emerald-300">{status}</p>}
      {error && <p role="alert" className="max-w-64 text-red-300">{error}</p>}
    </div>
  );
}
