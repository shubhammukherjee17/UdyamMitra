'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { auth } from '@/lib/firebase/config';
import { requestPasswordReset } from '@/lib/firebase/passwordRecovery';

export default function ForgotPasswordPage() {
  return <Suspense fallback={<div className="min-h-screen bg-[#0a0a0a]" />}><PasswordResetForm /></Suspense>;
}

function PasswordResetForm() {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const loginPath = useSearchParams().get('team') === '1' ? '/login?team=1' : '/login';

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending || sent) return;
    setSending(true);
    setError('');
    try {
      await requestPasswordReset(auth, email, new URL(loginPath, window.location.origin).href);
      setSent(true);
    } catch {
      setError('Could not request a reset link. Check your email address and try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0a0a0a] p-6 text-white">
      <section className="w-full max-w-md space-y-5 rounded-2xl border border-zinc-800 bg-[#141414] p-7">
        <BrandLogo variant="website" href="/" />
        <h1 className="text-2xl font-bold">Reset your password</h1>
        {sent ? (
          <p role="status" className="text-sm leading-relaxed text-emerald-300">
            If an account can be reset for that address, you&apos;ll receive an email with a link to choose a new password.
          </p>
        ) : (
          <>
            <p className="text-sm text-zinc-300">Enter the email address you use to sign in.</p>
            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="space-y-2">
                <label htmlFor="reset-email" className="block text-sm font-semibold text-zinc-200">Email address</label>
                <input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-xl border border-zinc-700 bg-[#0a0a0a] px-4 py-3 focus-visible:outline-2 focus-visible:outline-emerald-400"
                />
              </div>
              {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
              <button type="submit" disabled={sending} className="w-full rounded-xl bg-emerald-500 px-4 py-3 font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50">
                {sending ? 'Requesting link…' : 'Send reset link'}
              </button>
            </form>
          </>
        )}
        <Link href={loginPath} className="inline-block text-sm font-semibold text-emerald-400 hover:text-emerald-300">Back to sign in</Link>
      </section>
    </main>
  );
}
