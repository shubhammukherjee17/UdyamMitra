'use client';

import { useState, useEffect, useRef } from 'react';
import { loginDestination } from '@/lib/loginDestination';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  ChevronDown,
  ArrowRight,
  Lock,
  MapPin,
  Building2,
  Check,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { createUserWithEmailAndPassword, updateProfile, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { auth, db } from '@/lib/firebase/config';
import { completeInitialWorkspace, type InitialWorkspaceInput } from '@/lib/firebase/onboarding';
import { isClinicIndustry } from '@/lib/workspace/clinicIndustry';
import { useAuth } from '@/hooks/useAuth';
import { BrandLogo } from '@/components/ui/BrandLogo';

type SignupDraft = InitialWorkspaceInput & { email: string; password: string };

export default function SignUpPage() {
  const router = useRouter();
  const { user, profile, business, loading: sessionLoading, refreshProfile, logout } = useAuth();

  const [showPassword, setShowPassword] = useState(false);
  const [requestedStep, setStep] = useState(1);
  const [draft, setFormData] = useState<Partial<SignupDraft>>({});
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);

  const step = user ? Math.min(requestedStep, 2) : requestedStep;
  const signedInWithGoogle = user?.providerData.some(({ providerId }) => providerId === 'google.com');
  const complete = Boolean(profile?.currentBusinessId && profile.onboardingCompleted !== false);
  const ownedWorkspace = business && user?.uid === business.ownerId ? business : null;
  const formData: SignupDraft = {
    businessName: draft.businessName ?? ownedWorkspace?.name ?? '',
    industry: draft.industry ?? ownedWorkspace?.industry ?? '',
    gstin: draft.gstin ?? ownedWorkspace?.gstin ?? '',
    adminName: draft.adminName ?? profile?.name ?? user?.displayName ?? '',
    phone: draft.phone ?? profile?.phone ?? ownedWorkspace?.phone ?? '',
    email: user?.email ?? draft.email ?? '',
    password: draft.password ?? '',
  };

  useEffect(() => {
    if (!sessionLoading && complete) {
      const next = new URLSearchParams(window.location.search).get('next');
      router.replace(loginDestination(next?.startsWith('subscribe:') ? next : null));
    }
  }, [complete, router, sessionLoading]);

  useEffect(() => {
    const field = document.getElementById(step === 2 ? 'admin-name' : step === 3 ? 'admin-email' : 'biz-name');
    if (step > 1) field?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);

  useEffect(() => {
    if (error) document.querySelector('[role="alert"]')?.scrollIntoView({ block: 'center' });
  }, [error]);

  const handleNext = () => {
    setError('');
    setStep(step + 1);
  };

  const handleGoogleSignUp = async () => {
    setGoogleLoading(true);
    setError('');
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
      if (formData.businessName.trim() && formData.industry) setStep(2);
    } catch (error) {
      if ((error as { code?: string })?.code !== 'auth/popup-closed-by-user') {
        setError('Google sign-in could not be completed. Please try again.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSwitchAccount = async () => {
    setError('');
    try {
      await logout();
      setFormData({});
      setStep(1);
    } catch {
      setError('Could not sign out. Please try again.');
    }
  };

  const handleCompleteSetup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving.current || sessionLoading || complete) return;
    if (!formData.businessName.trim() || !formData.industry) {
      setError('Please provide your business name and industry type.');
      setStep(1);
      return;
    }
    if (!formData.adminName.trim() || !formData.phone.trim()) {
      setError('Please provide your full name and contact phone number.');
      setStep(2);
      return;
    }

    saving.current = true;
    setLoading(true);
    setError('');
    let account = auth.currentUser;
    try {
      if (!account) {
        const credential = await createUserWithEmailAndPassword(auth, formData.email.trim(), formData.password);
        account = credential.user;
        setFormData({ ...formData, password: '' });
        setStep(2);
      }
      if (auth.currentUser !== account) return;
      const { completedNow } = await completeInitialWorkspace(db, account, formData);
      const name = formData.adminName.trim();
      if (completedNow && auth.currentUser === account && account.displayName !== name) {
        await updateProfile(account, { displayName: name }).catch(() => {});
      }
      if (auth.currentUser === account) await refreshProfile();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (account) {
        setError('Your account is signed in. Workspace setup could not be saved. Try completing setup again.');
      } else if (code === 'auth/email-already-in-use') {
        setError('Sign in with this email to resume setup or open your existing workspace.');
      } else if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements') {
        setError('Choose a stronger password and try again.');
      } else {
        setError('Could not create your account. Please check your details and try again.');
      }
    } finally {
      saving.current = false;
      setLoading(false);
    }
  };

  if (sessionLoading || complete) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a] text-emerald-400" role="status">
        <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
        <span className="sr-only">Loading your account</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[#0a0a0a] text-white font-sans selection:bg-emerald-500/30 selection:text-emerald-200">

      {/* Top Header for Mobile */}
      <div className="lg:hidden p-6 bg-[#0a0a0a] border-b border-zinc-800 flex justify-between items-center">
        <BrandLogo variant="website" size="sm" href="/" priority />
        <Link href="/login" className="text-sm font-semibold text-zinc-400 hover:text-white transition-colors">
          Login
        </Link>
      </div>

      {/* Left Stepper Panel */}
      <div className="hidden lg:flex w-[35%] bg-[#111] border-r border-zinc-800/80 p-12 flex-col relative shadow-xl z-10">
        <div className="mb-16 text-white">
          <BrandLogo variant="website" size="lg" href="/" priority glow />
        </div>

        <div className="flex-1">
          <div className="relative isolate px-4">
            {/* Step Vertical Line */}
            <div className="absolute left-8 top-10 bottom-10 w-0.5 bg-zinc-800 -z-10"></div>

            <div className="space-y-12">
              {/* Step 1 */}
              <div className="flex gap-6 relative">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-4 border-[#111] transition-colors duration-300 ${
                  step >= 1 ? 'bg-emerald-500 text-zinc-950 shadow-sm relative z-10' : 'bg-zinc-800 text-zinc-500 relative z-10'
                }`}>
                  {step > 1 ? <Check className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
                </div>
                <div className={`${step === 1 ? 'opacity-100' : 'opacity-40'} pt-1 transition-opacity`}>
                  <p className="text-[10px] font-bold tracking-widest text-zinc-500 uppercase mb-1">STEP 01</p>
                  <h3 className="font-bold text-white text-lg mb-1">Business Details</h3>
                  <p className="text-sm text-zinc-400 font-medium">Basic information about your company.</p>
                </div>
              </div>

              {/* Step 2 */}
              <div className="flex gap-6 relative">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-4 border-[#111] transition-colors duration-300 ${
                  step >= 2 ? 'bg-emerald-500 text-zinc-950 shadow-sm relative z-10' : 'bg-zinc-800 text-zinc-500 relative z-10'
                }`}>
                  {step > 2 || (user && step >= 2) ? <Check className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
                </div>
                <div className={`${step === 2 ? 'opacity-100' : 'opacity-40'} pt-1 transition-opacity`}>
                  <p className="text-[10px] font-bold tracking-widest text-zinc-500 uppercase mb-1">STEP 02</p>
                  <h3 className="font-bold text-white text-lg mb-1">Contact Info</h3>
                  <p className="text-sm text-zinc-400 font-medium leading-relaxed">
                    Primary administrator and phone details.
                  </p>
                </div>
              </div>

              {/* Step 3: Existing session or email credentials */}
              {user ? (
                <div className="flex gap-6 relative">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-4 border-[#111] bg-emerald-500 text-zinc-950 shadow-sm relative z-10">
                    <Check className="w-4 h-4" />
                  </div>
                  <div className="pt-1 opacity-100">
                    <p className="text-[10px] font-bold tracking-widest text-emerald-400 uppercase mb-1">AUTHENTICATED</p>
                    <h3 className="font-bold text-white text-lg mb-1">Signed-in account</h3>
                    <p className="text-sm text-zinc-400 font-medium leading-relaxed truncate max-w-[200px]">
                      {user.email}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex gap-6 relative">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-4 border-[#111] transition-colors duration-300 ${
                    step >= 3 ? 'bg-emerald-500 text-zinc-950 shadow-sm relative z-10' : 'bg-zinc-800 text-zinc-500 relative z-10'
                  }`}>
                    {step > 3 ? <Check className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  </div>
                  <div className={`${step === 3 ? 'opacity-100' : 'opacity-40'} pt-1 transition-opacity`}>
                    <p className="text-[10px] font-bold tracking-widest text-zinc-500 uppercase mb-1">STEP 03</p>
                    <h3 className="font-bold text-white text-lg mb-1">Secure Account</h3>
                    <p className="text-sm text-zinc-400 font-medium leading-relaxed">
                      Set up your credentials and security.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-3 mt-12 bg-zinc-900/80 p-4 rounded-xl border border-zinc-800">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-sm font-medium text-zinc-400 leading-relaxed">
            Your business data is secured with enterprise-grade encryption and local Indian compliance standards.
          </p>
        </div>
      </div>

      {/* Right Content Panel */}
      <div className="flex-1 flex flex-col pt-12 lg:pt-8 bg-[#0a0a0a] relative">
        <div className="hidden lg:flex justify-end pr-12 absolute top-12 right-0 w-full">
          <p className="text-sm font-medium text-zinc-400">
            Already have an account?{' '}
            <Link href="/login" className="text-white font-semibold hover:text-emerald-400 transition-colors ml-1">
              Login
            </Link>
          </p>
        </div>

        <div className="flex-1 flex items-center justify-center p-6 pb-24 lg:p-12">
          <div className="w-full max-w-[480px]">

            {/* Error Message Notification */}
            {error && (
              <div role="alert" className="bg-red-500/10 text-red-400 p-4 rounded-xl text-sm font-medium border border-red-500/20 mb-6 flex items-start gap-3 animate-in fade-in duration-300">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-400" />
                <div role="alert" className="flex-1">{error}</div>
              </div>
            )}

            {/* {signedInWithGoogle ? 'Google' : 'Signed in'} Account Card (When logged in via Google) */}
            {user && (
              <div className="p-4 bg-[#141414] border border-emerald-500/30 rounded-2xl mb-8 flex items-center justify-between shadow-lg shadow-emerald-950/20 backdrop-blur-sm animate-in fade-in slide-in-from-top-2 duration-400">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/30 flex items-center justify-center overflow-hidden shrink-0">
                    {user.photoURL ? (
                      <img 
                        src={user.photoURL}
                        alt={user.displayName || 'Account avatar'}
                        className="w-full h-full object-cover" 
                      />
                    ) : (
                      <span className="text-emerald-400 font-bold text-sm">
                        {user.displayName?.charAt(0) || user.email?.charAt(0) || 'U'}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-white truncate">
                        {user.displayName || 'Signed-in account'}
                      </p>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                        <CheckCircle2 className="w-3 h-3" /> {signedInWithGoogle ? 'Google' : 'Signed in'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 truncate">{user.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSwitchAccount} disabled={loading}
                  className="text-xs font-semibold text-zinc-400 hover:text-white px-3 py-1.5 rounded-lg hover:bg-zinc-800 transition-colors shrink-0 ml-2"
                >
                  Change
                </button>
              </div>
            )}

            {/* ============================================================ */}
            {/* STEP 1: BUSINESS DETAILS */}
            {/* ============================================================ */}
            {step === 1 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-500">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-bold tracking-widest text-emerald-400 uppercase bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                    Step 1 of {user ? '2' : '3'}
                  </span>
                  {user && (
                    <span className="text-xs text-zinc-500 font-medium">Business Configuration</span>
                  )}
                </div>

                <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-white mb-3">
                  {user ? 'Tell us about your business' : 'Create your business account'}
                </h1>
                <p className="text-zinc-400 font-medium text-base leading-relaxed mb-8">
                  {user
                    ? "Let's configure your business details to customize your invoices, tax calculations, and dashboard experience."
                    : "Start with your business name and industry. You can add your first product or service while creating an invoice."}
                </p>

                {/* Google Sign-Up Quick Action (Only show if signed out) */}
                {!user && (
                  <>
                    <button
                      type="button"
                      id="google-signup-btn"
                      onClick={handleGoogleSignUp}
                      disabled={googleLoading || loading}
                      className="w-full flex items-center justify-center gap-3 py-3.5 px-4 bg-[#141414] border border-zinc-800 hover:border-zinc-700 rounded-xl hover:bg-zinc-900 transition-all font-semibold text-white mb-6 group disabled:opacity-50 shadow-sm active:scale-[0.99]"
                    >
                      {googleLoading ? (
                        <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
                      ) : (
                        <svg viewBox="0 0 24 24" width="20" height="20" xmlns="http://www.w3.org/2000/svg">
                          <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                          <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                          <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                          <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                        </svg>
                      )}
                      Sign up with Google
                    </button>

                    <div className="flex items-center gap-4 mb-6">
                      <div className="flex-1 border-t border-zinc-800"></div>
                      <span className="text-[11px] font-bold text-zinc-500 tracking-wider uppercase">
                        OR CONTINUE WITH EMAIL
                      </span>
                      <div className="flex-1 border-t border-zinc-800"></div>
                    </div>
                  </>
                )}

                <div className="space-y-5">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center" htmlFor="biz-name">
                      Business Name <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <input
                      id="biz-name" autoComplete="organization"
                      type="text"
                      value={formData.businessName}
                      onChange={(e) => setFormData({ ...formData, businessName: e.target.value })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                      placeholder="e.g. Apex Diagnostics or Bharat Traders"
                    />
                  </div>

                  <div className="space-y-2 relative">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center" htmlFor="biz-industry">
                      Industry Type <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <div className="relative">
                      <select
                        id="biz-industry"
                        value={formData.industry}
                        onChange={(e) => setFormData({ ...formData, industry: e.target.value })}
                        className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium appearance-none"
                      >
                        <option value="">Select an industry</option>
                        <option value="clinic">Clinic & Healthcare Practice</option>
                        <option value="hospital">Hospital & Polyclinic</option>
                        <option value="pharmacy">Pharmacy & Medical Store</option>
                        <option value="retail">Retail & E-commerce</option>
                        <option value="software">Software & IT</option>
                        <option value="services">Professional Services</option>
                        <option value="manufacturing">Manufacturing</option>
                        <option value="other">Other</option>
                      </select>
                      <ChevronDown aria-hidden="true" className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-500 w-5 h-5 pointer-events-none" />
                    </div>
                    <p className="text-sm text-zinc-400" aria-live="polite">{isClinicIndustry(formData.industry)
                      ? 'Includes patient records, clinic billing and pharmacy stock.'
                      : ['services', 'software'].includes(formData.industry)
                        ? 'Add services by the hour or unit. No opening stock needed.'
                        : 'Choose a healthcare industry for clinic tools. All workspaces support billing and inventory.'}</p>
                  </div>

                  <details className="space-y-2">
                    <summary className="cursor-pointer py-2 text-sm text-emerald-300">Add GSTIN (optional)</summary>
                    <input
                      id="biz-gstin" aria-label="GSTIN"
                      type="text"
                      value={formData.gstin}
                      onChange={(e) => setFormData({ ...formData, gstin: e.target.value.toUpperCase() })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium uppercase"
                      placeholder="Enter your 15-character GSTIN"
                      maxLength={15}
                    />
                    <p className="text-xs text-zinc-500 font-medium">Add your GSTIN for GST documents. Review the details and complete submission on the relevant portal.</p>
                  </details>

                  <button
                    type="button"
                    id="step1-continue-btn"
                    onClick={handleNext}
                    disabled={!formData.businessName.trim() || !formData.industry}
                    className="w-full flex justify-center items-center py-3.5 px-4 rounded-xl text-zinc-950 font-semibold text-sm bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-sm mt-8 gap-2 group tracking-wide cursor-pointer"
                  >
                    Continue to Contact Info <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </button>

                  <p className="text-center text-xs font-medium text-zinc-500 px-8 pt-4">
                    By continuing, you agree to our{' '}
                    <Link href="/terms-of-service" className="font-semibold text-white underline underline-offset-2 decoration-zinc-700 hover:text-emerald-400 transition-colors">
                      Terms of Service
                    </Link>{' '}
                    and{' '}
                    <Link href="/privacy-policy" className="font-semibold text-white underline underline-offset-2 decoration-zinc-700 hover:text-emerald-400 transition-colors">
                      Privacy Policy
                    </Link>.
                  </p>
                </div>
              </div>
            )}

            {/* ============================================================ */}
            {/* STEP 2: CONTACT INFO */}
            {/* ============================================================ */}
            {step === 2 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-500">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-bold tracking-widest text-emerald-400 uppercase bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                    Step 2 of {user ? '2' : '3'}
                  </span>
                  <span className="text-xs text-zinc-500 font-medium">Administrator Profile</span>
                </div>

                <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-white mb-3">
                  Contact Information
                </h1>
                <p className="text-zinc-400 font-medium text-base leading-relaxed mb-8">
                  Who will be the primary administrator managing this business workspace?
                </p>

                <div className="space-y-5">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center" htmlFor="admin-name">
                      Admin Full Name <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <input
                      id="admin-name" autoComplete="name"
                      type="text"
                      value={formData.adminName}
                      onChange={(e) => setFormData({ ...formData, adminName: e.target.value })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                      placeholder="e.g. Dr. Rajesh Sharma"
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center" htmlFor="admin-phone">
                      Phone Number <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <input
                      id="admin-phone" autoComplete="tel"
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                      placeholder="+91 98765 43210"
                    />
                    <p className="text-xs text-zinc-500 font-medium">Saved as your business contact number. You choose when to share invoices.</p>
                  </div>

                  {user && (
                    <div className="p-4 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-2 mt-4">
                      <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                        <Sparkles className="w-4 h-4 text-emerald-400" />
                        <span>Ready to launch</span>
                      </div>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        You are signed in as {user.email}. Complete setup to open your business workspace.
                      </p>
                    </div>
                  )}

                  <div className="flex gap-4 mt-8">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="w-1/3 flex justify-center items-center py-3.5 px-4 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 font-medium hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      Back
                    </button>

                    {user ? (
                      <button
                        type="button"
                        id="complete-google-registration-btn"
                        onClick={handleCompleteSetup}
                        disabled={loading || !formData.adminName.trim() || !formData.phone.trim()}
                        className="w-2/3 flex justify-center flex-1 items-center py-3.5 px-4 rounded-xl text-zinc-950 font-semibold text-sm bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-sm gap-2 group tracking-wide cursor-pointer"
                      >
                        {loading ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-zinc-950" />
                            Activating Workspace...
                          </>
                        ) : (
                          <>
                            Complete Setup & Launch <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        id="step2-continue-btn"
                        onClick={handleNext}
                        disabled={!formData.adminName.trim() || !formData.phone.trim()}
                        className="w-2/3 flex justify-center flex-1 items-center py-3.5 px-4 rounded-xl text-zinc-950 font-semibold text-sm bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-sm gap-2 group tracking-wide cursor-pointer"
                      >
                        Secure Account <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================ */}
            {/* STEP 3: SECURE ACCOUNT (EMAIL/PASSWORD USERS ONLY) */}
            {/* ============================================================ */}
            {step === 3 && !user && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-500">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-bold tracking-widest text-emerald-400 uppercase bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                    Step 3 of 3
                  </span>
                  <span className="text-xs text-zinc-500 font-medium">Security Credentials</span>
                </div>

                <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-white mb-3">
                  Secure Your Account
                </h1>
                <p className="text-zinc-400 font-medium text-base mb-8">
                  Create your login credentials for UdyamMitra.
                </p>

                <form onSubmit={handleCompleteSetup} className="space-y-5">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center" htmlFor="admin-email">
                      Admin Email <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <input
                      id="admin-email"
                      autoComplete="email"
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                      placeholder="admin@company.com"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center" htmlFor="admin-password">
                      Password <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <input
                      id="admin-password"
                      autoComplete="new-password"
                      type={showPassword ? 'text' : 'password'} minLength={6}
                      required
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                      placeholder="Create a strong password"
                    />
                    <label className="flex items-center gap-2 py-2 text-sm text-zinc-300">
                      <input type="checkbox" checked={showPassword} onChange={e => setShowPassword(e.target.checked)} />
                      Show password
                    </label>
                  </div>

                  <div className="flex gap-4 pt-4 mt-8">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="w-1/3 flex justify-center items-center py-3.5 px-4 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 font-medium hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      id="email-register-submit-btn"
                      disabled={loading || !formData.email || !formData.password}
                      className="w-2/3 flex justify-center items-center py-3.5 px-4 rounded-xl text-zinc-950 font-semibold text-sm tracking-wide bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-sm flex-1 gap-2 cursor-pointer"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-zinc-950" />
                          Creating Account...
                        </>
                      ) : (
                        'Create Account'
                      )}
                    </button>
                  </div>
                </form>
              </div>
            )}

          </div>
        </div>

        {/* Footer Links */}
        <div className="mt-auto pt-8 pb-8 w-full flex flex-wrap justify-center gap-4 sm:gap-8 text-[10px] sm:text-[11px] font-bold tracking-widest text-slate-500 uppercase px-6 lg:pl-12">
          <Link href="/help-center" className="hover:text-white transition-colors">Help Center</Link>
          <Link href="/security" className="hover:text-white transition-colors">Security</Link>
          <Link href="/help-center#contact-support" className="hover:text-white transition-colors">Contact Support</Link>
        </div>
      </div>

    </div>
  );
}
