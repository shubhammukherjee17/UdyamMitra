'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { EmailAuthProvider, GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, type User } from 'firebase/auth';
import { Download, ShieldCheck } from 'lucide-react';
import type { PrivacyState } from '@/lib/account/privacy';
import { auth } from '@/lib/firebase/config';
import { useAuth } from '@/hooks/useAuth';

const card = 'rounded-2xl border border-white/10 bg-white/[0.025] p-5 sm:p-6 space-y-3';
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-50';
const input = 'min-h-11 w-full rounded-xl border border-white/20 bg-black/20 px-3 text-base text-white';
type Action = 'export' | 'revoke' | 'cloud' | 'request' | 'cancel';

async function send(user: User, body: object) {
  const token = await user.getIdToken();
  if (auth.currentUser !== user) throw new Error('Account changed.');
  const response = await fetch('/api/account', {
    redirect: 'error',
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (auth.currentUser !== user) throw new Error('Account changed.');
  if (!response.ok) throw new Error(data.error || 'Refresh to check your account.');
  return data;
}

export default function AccountPage() {
  const { user, loading } = useAuth();
  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-8 text-sm leading-relaxed text-zinc-300 sm:py-14">
      <Link href={user ? '/dashboard' : '/'} className="inline-block py-2 text-emerald-300">← Back to {user ? 'workspace' : 'home'}</Link>
      <h1 className="flex items-center gap-3 text-2xl font-semibold text-white"><ShieldCheck className="text-emerald-400" />Account &amp; privacy</h1>
      {loading ? <p role="status">Loading account…</p> : user ? <Controls key={user.uid} user={user} /> :
        <Link href="/login" className={button}>Sign in to manage your account</Link>}
      <Link href="/privacy-policy" className="inline-block py-2 text-emerald-300 underline">Privacy policy</Link>
    </main>
  );
}

function Controls({ user }: { user: User }) {
  const { logout } = useAuth();
  const [data, setData] = useState<PrivacyState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState<Action>();
  const dialog = useRef<HTMLDialogElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLInputElement>(null);
  const hasPassword = user.providerData.some(p => p.providerId === 'password');
  const hasGoogle = user.providerData.some(p => p.providerId === 'google.com');

  useEffect(() => {
    let active = true;
    send(user, { action: 'status' }).then(result => {
      if (active) setData(result);
    }).catch(() => { if (active) setError('Could not load your account. Refresh to retry.'); });
    return () => { active = false; };
  }, [user]);

  if (!data) return <p role="status">{error || 'Checking privacy settings…'}</p>;
  const pending = data.deletion;
  const labels = {
    export: 'Download personal data', cloud: data.cloud ? 'Disable cloud AI' : 'Enable cloud AI',
    request: 'Request deletion', cancel: 'Cancel deletion request', revoke: 'Sign out everywhere',
  };
  function begin(next: Action) {
    setAction(next);
    setError('');
    setNotice('');
    dialog.current?.showModal();
  }
  async function confirm(google: boolean) {
    if (!action || busy || !data) return;
    if (action === 'request' && confirmation.current?.value !== 'DELETE') {
      setError('Type DELETE to confirm.');
      return;
    }
    setBusy(true);
    setError('');
    let verified = false;
    try {
      if (google) await reauthenticateWithPopup(user, new GoogleAuthProvider());
      else await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, password.current!.value));
      verified = true;
      const result = await send(user, {
        action, ...(['request', 'cancel', 'cloud'].includes(action) ? { revision: data.revision } : {}),
        ...(action === 'request' ? { confirmation: 'DELETE' } : {}),
        ...(action === 'cloud' ? { enabled: !data.cloud } : {}),
        ...(action === 'cancel' ? { caseId: data.deletion?.caseId } : {}),
      });
      if (action === 'export') {
        const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'my-account.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        setNotice('Download started. Keep your file private.');
      } else if (action === 'revoke') {
        await logout();
      } else {
        setData(result);
        setNotice('Account updated.');
      }
      dialog.current?.close();
    } catch (err) {
      setError(!verified ? 'Verification failed. Confirm your sign-in details and try again.' :
        err instanceof Error && err.message.includes('Account status changed') ? err.message :
          'Could not confirm the result. Refresh and check your status before retrying.');
    } finally {
      if (password.current) password.current.value = '';
      setBusy(false);
    }
  }
  return (
    <>
      <p className="break-all">{user.email}</p>
      <p role="status" className="text-emerald-300">{notice}</p>
      <section className={card}>
        <h2 className="text-lg font-semibold text-white">Cloud AI · {pending ? 'Paused' : data.cloud ? 'Enabled' : 'Disabled'}</h2>
        <p>Applies to your account across all businesses. Disabling blocks new cloud chat, tax, financial analysis, extraction and document scan requests. Local assistant answers remain available.</p>
        {!pending && <button className={button} onClick={() => begin('cloud')}>{labels.cloud}</button>}
      </section>
      <section className={card}>
        <h2 className="text-lg font-semibold text-white">Personal data</h2>
        <p>Download your sign-in details, profile, preferences and recent privacy activity as JSON. Business records and other users’ details are excluded.</p>
        <button className={button} onClick={() => begin('export')}><Download size={16} />{labels.export}</button>
      </section>
      <section className={card}>
        <h2 className="text-lg font-semibold text-white">Sessions</h2>
        <p>Revoke refresh tokens on all devices and sign out here. Other sessions may retain access until existing tokens expire.</p>
        <button className={button} onClick={() => begin('revoke')}>{labels.revoke}</button>
      </section>
      <section className={card}>
        <h2 className="text-lg font-semibold text-white">Account deletion</h2>
        {pending ? <>
          <p className="text-amber-200">{pending.status === 'pending' ? 'Pending review' : 'Under review'} · Due {new Date(pending.due).toLocaleDateString()}</p>
          <p className="break-all">Reference {pending.caseId}</p>
          <p>Cloud AI is paused until cancellation. For help, contact privacy@udyammitra.com with your reference.</p>
          {pending.status === 'pending' && <button className={button} onClick={() => begin('cancel')}>{labels.cancel}</button>}
        </> : <>
          <p>Request permanent removal of your account within 30 days. You can cancel until review begins. A reviewer must address business ownership, shared financial records and backups separately. This request does not erase a workspace.</p>
          <button className={button + ' text-rose-300'} onClick={() => begin('request')}>{labels.request}</button>
        </>}
      </section>
      {data.events.length > 0 && <section className={card}>
        <h2 className="text-lg font-semibold text-white">Recent privacy activity</h2>
        {data.events.slice().reverse().map((event, i) => <p key={data.revision - i}>{event.action} · {new Date(event.at).toLocaleString()}</p>)}
      </section>}
      <dialog ref={dialog} aria-labelledby="verify-title" className="m-auto max-h-[90dvh] w-[min(92vw,26rem)] overflow-y-auto rounded-2xl bg-zinc-900 p-6 text-zinc-200 backdrop:bg-black/75"
        onCancel={event => { if (busy) event.preventDefault(); }} onClose={() => setAction(undefined)}>
        {action && <form className="space-y-4" onSubmit={event => { event.preventDefault(); void confirm(!hasPassword); }}>
          <h2 id="verify-title" className="text-lg font-semibold">{labels[action]}</h2>
          {action === 'request' && <label className="block">Type DELETE to request permanent account removal
            <input className={input} ref={confirmation} autoComplete="off" />
          </label>}
          {hasPassword && <label className="block">Current password
            <input type="password" autoComplete="current-password" className={input} ref={password} required />
          </label>}
          {error && <p role="alert" className="text-rose-300">{error}</p>}
          <div className="flex flex-wrap gap-2">
            {hasPassword && <button disabled={busy} className={button}>Verify and continue</button>}
            {hasGoogle && <button disabled={busy} type={hasPassword ? 'button' : 'submit'} onClick={hasPassword ? () => void confirm(true) : undefined} className={button}>Verify with Google</button>}
            <button type="button" disabled={busy} className={button} onClick={() => dialog.current?.close()}>Go back</button>
          </div>
        </form>}
      </dialog>
    </>
  );
}
