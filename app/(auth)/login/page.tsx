'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { loginDestination } from '@/lib/loginDestination';
import { setPersistence, browserLocalPersistence, browserSessionPersistence, createUserWithEmailAndPassword, sendEmailVerification, signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { auth } from '@/lib/firebase/config';
import { Loader2, Check } from 'lucide-react';
import Link from 'next/link';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { useAuth } from '@/hooks/useAuth';

export default function LoginPage() {
  return <Suspense fallback={<div className="min-h-screen bg-[#0a0a0a]" />}><LoginForm /></Suspense>;
}

function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const params = useSearchParams();
  const isTeamLogin = params.get('team') === '1';
  const destination = loginDestination(isTeamLogin ? null : params.get('next'));
  const [remember, setRemember] = useState(false);
  const persist = () => setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
  const { user, refreshProfile } = useAuth();
  const [createInviteAccount, setCreateInviteAccount] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState('');

  const sendVerification = async () => {
    const current = auth.currentUser;
    if (!current) return;
    setLoading(true);
    setError('');
    try {
      await sendEmailVerification(current, { url: window.location.origin + '/login?team=1' });
      setVerificationMessage('Verification email sent. Open the link, then return here to continue.');
    } catch {
      setError('Could not send a verification email. Wait a moment and try again.');
    } finally {
      setLoading(false);
    }
  };

  const continueAfterVerification = async () => {
    const current = auth.currentUser;
    if (!current) return;
    setLoading(true);
    setError('');
    try {
      await current.reload();
      if (!current.emailVerified) {
        setError('This email is still unverified. Open the verification link and try again.');
        return;
      }
      await current.getIdToken(true);
      await refreshProfile();
      router.push('/dashboard');
    } catch {
      setError('Could not check verification. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      await persist();
      const result = isTeamLogin && createInviteAccount
        ? await createUserWithEmailAndPassword(auth, email, password)
        : await signInWithEmailAndPassword(auth, email, password);
      if (!isTeamLogin || result.user.emailVerified) router.push(destination);
      else if (createInviteAccount) await sendVerification();
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to login');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError('');

    try {
      await persist();
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      if (isTeamLogin) {
        if (result.user.emailVerified) router.push('/dashboard');
        return;
      }
      router.push(destination);
    } catch (err: unknown) {
      const message = (err as Error).message || 'Failed to login with Google';
      if (!message.includes('popup-closed-by-user')) {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  if (isTeamLogin && user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a] p-6 text-white">
        <section className="w-full max-w-md space-y-5 rounded-2xl border border-zinc-800 bg-[#141414] p-7">
          <BrandLogo variant="website" href="/" />
          <h1 className="text-2xl font-bold">Accept your team invitation</h1>
          <p className="text-sm text-zinc-300">Signed in as {user.email}. Use the same email address the owner invited.</p>
          {verificationMessage && <p role="status" className="text-sm text-emerald-300">{verificationMessage}</p>}
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          {!user.emailVerified && <button type="button" onClick={sendVerification} disabled={loading} className="block font-semibold text-emerald-400">Send verification email</button>}
          <button type="button" onClick={continueAfterVerification} disabled={loading} className="rounded-xl bg-emerald-500 px-4 py-2 font-semibold text-black disabled:opacity-50">
            {user.emailVerified ? 'Open workspace' : 'I’ve verified my email'}
          </button>
          <button type="button" onClick={() => void auth.signOut()} className="block text-sm text-zinc-300">Use a different account</button>
        </section>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#0a0a0a] text-white font-sans">

      {/* Left Dark Panel */}
      <div className="hidden lg:flex lg:w-[45%] bg-[#111] border-r border-white/5 text-white p-12 flex-col relative overflow-hidden">
        {/* Logo */}
        <div className="mb-16 relative z-10">
          <BrandLogo variant="website" size="lg" href="/" priority glow />
        </div>

        <div className="relative z-10 max-w-lg">
          <h1 className="text-5xl font-bold tracking-tight mb-6 leading-[1.1]">
            Empower your <br />
            business with <br />
            <span className="text-emerald-400">Precision</span> <br />
            accounting.
          </h1>
          <p className="text-slate-400 text-lg mb-12 max-w-md">
            Automate invoicing, track real-time margins, and maintain compliance with a platform built for Indian business owners.
          </p>

          {/* Invoice Mockup Card */}
          <div className="bg-[#141414] border border-zinc-800 rounded-2xl p-6 shadow-xl relative">
            <div className="flex justify-between items-start mb-6">
              <div>
                <p className="text-[10px] font-bold tracking-widest text-emerald-400 uppercase mb-1">INVOICE #8842</p>
                <h3 className="text-white font-bold text-lg">Design Agency Co.</h3>
              </div>
              <span className="text-xs font-semibold text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">PAID</span>
            </div>
            <div className="w-3/4 h-2 bg-white/5 rounded-full mb-3"></div>
            <div className="w-1/2 h-2 bg-white/5 rounded-full mb-8"></div>
            <div className="flex justify-between items-end">
              <span className="text-sm text-slate-400 font-medium tracking-wide">Total Amount</span>
              <span className="text-3xl font-bold text-white">₹4,250.00</span>
            </div>
          </div>
        </div>

        <div className="mt-auto relative z-10 pt-12">
          <p className="text-slate-500 text-sm italic">&quot;The most intuitive financial platform we&apos;ve ever used.&quot; — Founder, UdyamMitra</p>
        </div>
      </div>

      {/* Right Light Panel */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 lg:p-12 relative">
        <div className="w-full max-w-[440px]">
          {/* Mobile-only Logo */}
          <div className="lg:hidden flex justify-center mb-8">
            <BrandLogo variant="website" size="md" href="/" priority />
          </div>

          {/* Top Toggle */}
          <div className="flex bg-white/5 p-1.5 rounded-xl mb-12 border border-zinc-800">
            <button className="flex-1 py-2.5 text-sm font-semibold bg-white/10 text-white rounded-lg shadow-sm border border-white/10">
              Login
            </button>
            <Link href="/signup" className="flex-1 py-2.5 text-sm font-medium text-zinc-400 text-center hover:text-white transition-colors">
              Sign Up
            </Link>
          </div>

          <div className="mb-8">
            <h2 className="text-3xl font-bold tracking-tight text-white mb-2">{isTeamLogin ? 'Join your team' : 'Welcome back'}</h2>
            <p className="text-zinc-400 font-medium">{isTeamLogin ? 'Use the email address on your invitation.' : 'Please enter your details to sign in.'}</p>
            {isTeamLogin && <button type="button" onClick={() => setCreateInviteAccount(!createInviteAccount)} className="mt-3 text-sm font-semibold text-emerald-400">
              {createInviteAccount ? 'I already have an account' : 'Create an account with the invited email'}
            </button>}
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 py-3 px-4 bg-[#141414] border border-zinc-800 rounded-xl hover:bg-zinc-900 transition-colors font-medium text-white mb-6 group disabled:opacity-50 shadow-sm"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" xmlns="http://www.w3.org/2000/svg">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
            </svg>
            Continue with Google
          </button>

          <div className="flex items-center gap-4 mb-6">
            <div className="flex-1 border-t border-zinc-800"></div>
            <span className="text-xs font-semibold text-zinc-500 tracking-wider">OR SIGN IN WITH EMAIL</span>
            <div className="flex-1 border-t border-zinc-800"></div>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            {error && (
              <div className="bg-red-500/10 text-red-400 p-4 rounded-xl text-sm font-medium border border-red-500/20">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase" htmlFor="email">Business Email</label>
              <input
                id="email"
                type="email"
                required
                className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase" htmlFor="password">Password</label>
                <Link href={isTeamLogin ? '/forgot-password?team=1' : '/forgot-password'} className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 transition-colors">Forgot Password?</Link>
              </div>
              <input
                id="password"
                type="password"
                required
                className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            <div className="flex items-center mb-6 pt-2">
              <div className="flex items-center h-5">
                <div className="relative flex items-center justify-center w-5 h-5">
                  <input
                    id="remember" checked={remember} onChange={event => setRemember(event.target.checked)}
                    type="checkbox"
                    className="appearance-none w-5 h-5 bg-[#141414] border border-zinc-700 rounded checked:bg-emerald-500 checked:border-emerald-500 transition-colors cursor-pointer"
                  />
                  <Check className="w-3 h-3 text-zinc-950 absolute pointer-events-none opacity-0 data-[checked=true]:opacity-100" data-checked={remember} aria-hidden="true" />
                </div>
              </div>
              <div className="ml-3">
                <label htmlFor="remember" className="text-sm font-medium text-zinc-400 cursor-pointer">
                  Keep me signed in
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center items-center py-3.5 px-4 rounded-xl text-sm font-semibold text-zinc-950 bg-emerald-500 hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:opacity-50 transition-all active:scale-[0.98] shadow-sm tracking-wide gap-2"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : createInviteAccount ? 'Create account' : 'Sign In'}
              {!loading && <span className="text-base leading-none">→</span>}
            </button>
          </form>

          <p className="mt-8 text-center text-sm text-zinc-400 font-medium">
            New to the platform? <Link href="/signup" className="text-white border-b border-zinc-700 font-medium pb-0.5 hover:text-emerald-400 hover:border-emerald-400 transition-colors">Create an account</Link>
          </p>

        </div>

        <div className="mt-auto pb-8 pt-8 w-full flex flex-wrap justify-center gap-4 sm:gap-6 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 px-6">
          <Link href="/privacy-policy" className="hover:text-white transition-colors">Privacy Policy</Link>
          <Link href="/terms-of-service" className="hover:text-white transition-colors">Terms of Service</Link>
          <Link href="/help-center#contact-support" className="hover:text-white transition-colors">Contact Support</Link>
        </div>
      </div>
    </div>
  );
}
