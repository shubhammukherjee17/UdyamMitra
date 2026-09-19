'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, ChevronDown, ArrowRight, Lock, MapPin, Building2, Check } from 'lucide-react';
import Link from 'next/link';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { auth } from '@/lib/firebase/config';
import { setDocument, addDocument } from '@/lib/firebase/firestore';

export default function SignUpPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    businessName: '',
    industry: '',
    gstin: '',
    adminName: '',
    phone: '',
    email: '',
    password: ''
  });

  const [loading, setLoading] = useState(false);
  const handleNext = () => setStep(step + 1);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { user } = await createUserWithEmailAndPassword(auth, formData.email, formData.password);
      
      await updateProfile(user, { displayName: formData.adminName });

      // Create Business with complete contact and tax info
      const businessId = await addDocument('businesses', {
        name: formData.businessName,
        industry: formData.industry,
        gstin: formData.gstin || '',
        phone: formData.phone || '',
        email: formData.email,
        address: '',
        upiId: '',
        ownerId: user.uid,
        createdAt: new Date().toISOString()
      });

      // Create User Profile linked to Business
      await setDocument('users', user.uid, {
        id: user.uid,
        name: formData.adminName,
        email: formData.email,
        phone: formData.phone || '',
        currentBusinessId: businessId,
        businesses: [{ businessId, role: 'owner' }],
        plan: 'free',
        trialExpiresAt: Date.now() + 30 * 86400000
      });

      // If industry is clinic / hospital / healthcare, initialize clinic settings automatically
      const isClinicIndustry = ['clinic', 'hospital', 'healthcare', 'polyclinic', 'pharmacy'].includes(
        formData.industry.toLowerCase()
      );

      if (isClinicIndustry) {
        await setDocument(`businesses/${businessId}/clinic_settings`, 'general', {
          clinicName: formData.businessName,
          doctorInCharge: formData.adminName,
          tagline: '',
          regNumber: '',
          address: '',
          phone: formData.phone || '',
          email: formData.email,
          gstin: formData.gstin || '',
          billPrefix: 'CLN',
          defaultTaxRate: 0,
          upiId: '',
          termsAndConditions: '1. Please retain this bill for all insurance and tax purposes.\n2. Consultations valid for 7 days for review without extra fees.\n3. Pharmacy goods once sold cannot be returned without original batch seal.',
          activeRole: 'Owner/Admin'
        });
      }

      router.push('/dashboard');
    } catch (error) {
      console.error(error);
      alert('Failed to register.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[#0a0a0a] text-white font-sans">

      {/* Top Header for Mobile */}
      <div className="lg:hidden p-6 bg-[#0a0a0a] border-b border-zinc-800 flex justify-between items-center">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-emerald-500 flex items-center justify-center">
            <div className="w-2 h-2 bg-zinc-950 rounded-[2px]"></div>
          </div>
          <span className="font-bold text-lg tracking-tight text-white">UdyamMitra</span>
        </div>
        <Link href="/login" className="text-sm font-semibold text-zinc-400 hover:text-white transition-colors">Login</Link>
      </div>

      {/* Left Panel */}
      <div className="hidden lg:flex w-[35%] bg-[#111] border-r border-zinc-800/80 p-12 flex-col relative shadow-xl z-10">
        <div className="flex items-center gap-2 mb-20 text-white">
          <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center shadow-sm">
            <div className="w-3 h-3 bg-zinc-950 rounded-sm"></div>
          </div>
          <span className="font-bold text-xl tracking-tight">UdyamMitra</span>
        </div>

        <div className="flex-1">
          <div className="relative isolate px-4">
            {/* Step Line */}
            <div className="absolute left-8 top-10 bottom-10 w-0.5 bg-zinc-800 -z-10"></div>

            <div className="space-y-12">
              {/* Step 1 */}
              <div className="flex gap-6 relative">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-4 border-[#111] ${step >= 1 ? 'bg-emerald-500 text-zinc-950 shadow-sm relative z-10' : 'bg-zinc-800 text-zinc-500 relative z-10'}`}>
                  {step > 1 ? <Check className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
                </div>
                <div className={`${step === 1 ? 'opacity-100' : 'opacity-40'} pt-1`}>
                  <p className="text-[10px] font-bold tracking-widest text-zinc-500 uppercase mb-1">STEP 01</p>
                  <h3 className="font-bold text-white text-lg mb-1">Business Details</h3>
                  <p className="text-sm text-zinc-400 font-medium">Basic information about your company.</p>
                </div>
              </div>

              {/* Step 2 */}
              <div className="flex gap-6 relative">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-4 border-[#111] ${step >= 2 ? 'bg-emerald-500 text-zinc-950 shadow-sm relative z-10' : 'bg-zinc-800 text-zinc-500 relative z-10'}`}>
                  {step > 2 ? <Check className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
                </div>
                <div className={`${step === 2 ? 'opacity-100' : 'opacity-40'} pt-1`}>
                  <p className="text-[10px] font-bold tracking-widest text-zinc-500 uppercase mb-1">STEP 02</p>
                  <h3 className="font-bold text-white text-lg mb-1">Contact Info</h3>
                  <p className="text-sm text-zinc-400 font-medium leading-relaxed">Primary contact and address<br />details.</p>
                </div>
              </div>

              {/* Step 3 */}
              <div className="flex gap-6 relative">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border-4 border-[#111] ${step >= 3 ? 'bg-emerald-500 text-zinc-950 shadow-sm relative z-10' : 'bg-zinc-800 text-zinc-500 relative z-10'}`}>
                  {step > 3 ? <Check className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                </div>
                <div className={`${step === 3 ? 'opacity-100' : 'opacity-40'} pt-1`}>
                  <p className="text-[10px] font-bold tracking-widest text-zinc-500 uppercase mb-1">STEP 03</p>
                  <h3 className="font-bold text-white text-lg mb-1">Secure Account</h3>
                  <p className="text-sm text-zinc-400 font-medium leading-relaxed">Set up your credentials and<br />security.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-start gap-3 mt-12 bg-zinc-900/80 p-4 rounded-xl border border-zinc-800">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-sm font-medium text-zinc-400 leading-relaxed">
            Your business data is secured with enterprise-grade encryption and local Indian compliance.
          </p>
        </div>
      </div>

      {/* Right Panel */}
      <div className="flex-1 flex flex-col pt-12 lg:pt-8 bg-[#0a0a0a] relative">
        <div className="hidden lg:flex justify-end pr-12 absolute top-12 right-0 w-full">
          <p className="text-sm font-medium text-zinc-400">
            Already have an account? <Link href="/login" className="text-white font-semibold hover:text-emerald-400 transition-colors ml-1">Login</Link>
          </p>
        </div>

        <div className="flex-1 flex items-center justify-center p-6 pb-24 lg:p-12">
          <div className="w-full max-w-[480px]">

            {step === 1 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-500">
                <p className="text-sm font-bold tracking-widest text-slate-500 uppercase mb-2">Registration Flow</p>
                <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-white mb-4">
                  Tell us about your <br /> business
                </h1>
                <p className="text-zinc-400 font-medium text-lg leading-relaxed mb-10">
                  We&apos;ll use this information to tailor your dashboard experience and ensure regulatory compliance.
                </p>

                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center">
                      Business Name <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.businessName}
                      onChange={(e) => setFormData({ ...formData, businessName: e.target.value })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                      placeholder="e.g. Acme Corp"
                    />
                  </div>

                  <div className="space-y-2 relative">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center">
                      Industry Type <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <div className="relative">
                      <select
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
                      <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-500 w-5 h-5 pointer-events-none" />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">GSTIN</label>
                      <span className="text-[10px] font-bold tracking-widest text-zinc-500 uppercase">OPTIONAL</span>
                    </div>
                    <input
                      type="text"
                      value={formData.gstin}
                      onChange={(e) => setFormData({ ...formData, gstin: e.target.value })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium uppercase"
                      placeholder="Enter 15-digit GSTIN"
                      maxLength={15}
                    />
                    <p className="text-xs text-zinc-500 font-medium">Providing GSTIN helps in faster tax reconciliation.</p>
                  </div>

                  <button
                    onClick={handleNext}
                    disabled={!formData.businessName || !formData.industry}
                    className="w-full flex justify-center items-center py-3.5 px-4 rounded-xl text-zinc-950 font-semibold text-sm bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-sm mt-8 gap-2 group tracking-wide"
                  >
                    Continue to Contact Info <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </button>

                  <p className="text-center text-xs font-medium text-zinc-500 px-8 pt-4">
                    By continuing, you agree to our <Link href="#" className="font-semibold text-white underline underline-offset-2 decoration-zinc-700 hover:text-emerald-400 transition-colors">Terms of Service</Link> and <Link href="#" className="font-semibold text-white underline underline-offset-2 decoration-zinc-700 hover:text-emerald-400 transition-colors">Privacy Policy</Link>.
                  </p>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-500">
                <p className="text-sm font-bold tracking-widest text-zinc-500 uppercase mb-2">Registration Flow</p>
                <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-white mb-4">
                  Contact Info
                </h1>
                <p className="text-zinc-400 font-medium text-lg leading-relaxed mb-10">
                  Who will be managing the primary administration for this account?
                </p>

                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center">
                      Admin Full Name <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.adminName}
                      onChange={(e) => setFormData({ ...formData, adminName: e.target.value })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                      placeholder="e.g. John Doe"
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center">
                      Phone Number <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <input
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                      placeholder="+91 98765 43210"
                    />
                  </div>

                  <div className="flex gap-4 mt-8">
                    <button
                      onClick={() => setStep(1)}
                      className="w-1/3 flex justify-center items-center py-3.5 px-4 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 font-medium hover:bg-zinc-800 transition-colors"
                    >
                      Back
                    </button>
                    <button
                      onClick={handleNext}
                      disabled={!formData.adminName || !formData.phone}
                      className="w-2/3 flex justify-center flex-1 items-center py-3.5 px-4 rounded-xl text-zinc-950 font-semibold text-sm bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-sm gap-2 group tracking-wide"
                    >
                      Secure Account <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="animate-in fade-in slide-in-from-right-4 duration-500">
                <p className="text-sm font-bold tracking-widest text-zinc-500 uppercase mb-2">Registration Flow</p>
                <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-white mb-4">
                  Secure Account
                </h1>
                <p className="text-zinc-400 font-medium text-lg mb-10">
                  Let&apos;s create your login credentials for UdyamMitra.
                </p>

                <form onSubmit={handleRegister} className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center">
                      Admin Email <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                      placeholder="admin@company.com"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase flex gap-1 items-center">
                      Password <span className="text-emerald-500 text-base leading-none">*</span>
                    </label>
                    <input
                      type="password"
                      required
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      className="w-full px-4 py-3 bg-[#141414] border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-colors placeholder:text-zinc-600 text-white font-medium"
                      placeholder="Create a strong password"
                    />
                  </div>

                  <div className="flex gap-4 pt-4 mt-8">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="w-1/3 flex justify-center items-center py-3.5 px-4 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 font-medium hover:bg-zinc-800 transition-colors"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={loading || !formData.email || !formData.password}
                      className="w-2/3 flex justify-center items-center py-3.5 px-4 rounded-xl text-zinc-950 font-semibold text-sm tracking-wide bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-sm flex-1 gap-2"
                    >
                      {loading ? 'Creating...' : 'Create Account'}
                    </button>
                  </div>
                </form>
              </div>
            )}

          </div>
        </div>

        {/* Footer Links */}
        <div className="mt-auto pt-8 pb-8 w-full flex flex-wrap justify-center gap-4 sm:gap-8 text-[10px] sm:text-[11px] font-bold tracking-widest text-slate-500 uppercase px-6 lg:pl-12">
          <Link href="#" className="hover:text-white transition-colors">Help Center</Link>
          <Link href="#" className="hover:text-white transition-colors">Security</Link>
          <Link href="#" className="hover:text-white transition-colors">Contact Support</Link>
        </div>
      </div>

    </div>
  );
}
