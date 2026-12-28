'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { isClinicIndustry } from '@/lib/workspace/clinicIndustry';
import { useAuth, NewBusinessInput } from '@/hooks/useAuth';
import {
  Save,
  Loader2,
  Building2,
  Plus,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  X,
  Stethoscope,
  Briefcase,
  Users
} from 'lucide-react';
import { getDocument, updateDocument } from '@/lib/firebase/firestore';
import { Business } from '@/types';

export default function SettingsPage() {
  const { 
    profile, 
    business: currentBusiness, 
    userBusinesses,
    updateCurrentBusiness, 
    createNewBusiness,
    isOwner,
    canManageTeam,
    checkPermission,
    activeBusinessRole
  } = useAuth();
  const [business, setBusiness] = useState<Business | null>(currentBusiness);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Multi-business list state
  const allBusinesses = userBusinesses.map((item) => item.business);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreatingBusiness, setIsCreatingBusiness] = useState(false);
  const [newBizForm, setNewBizForm] = useState<NewBusinessInput>({
    name: '',
    industry: 'other',
    gstin: '',
    phone: '',
    email: '',
    address: '',
    upiId: ''
  });

  const currentBusinessId = currentBusiness?.id;
  useEffect(() => {
    if (!currentBusinessId) return;
    let active = true;
    getDocument<Business>('businesses', currentBusinessId)
      .then((savedBusiness) => { if (active && savedBusiness) setBusiness(savedBusiness); })
      .catch((error) => { if (active && process.env.NODE_ENV !== 'production') console.error('Error fetching business', error); });
    return () => { active = false; };
  }, [currentBusinessId]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 200;
        const MAX_HEIGHT = 200;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.8);
        setBusiness((prev) => ({ ...(prev || {}), logoBase64: dataUrl } as Business));
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 300;
        const MAX_HEIGHT = 100;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/png', 0.85);
        setBusiness((prev) => ({ ...(prev || {}), signatureBase64: dataUrl } as Business));
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentBusiness || !business) return;

    setIsSaving(true);
    try {
      await updateDocument('businesses', currentBusiness.id, {
        name: business.name || '',
        tagline: business.tagline || '',
        industry: business.industry || 'other',
        gstin: business.gstin || '',
        address: business.address || '',
        phone: business.phone || '',
        email: business.email || '',
        upiId: business.upiId || '',
        logoBase64: business.logoBase64 || '',
        signatureBase64: business.signatureBase64 || ''
      });
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (error) {
      if (process.env.NODE_ENV !== 'production') console.error('Failed to save:', error);
      alert('Failed to save business profile.');
    }
    setIsSaving(false);
  };

  const handleCreateNewBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBizForm.name.trim()) {
      alert('Please enter a business name');
      return;
    }

    setIsCreatingBusiness(true);
    try {
      await createNewBusiness(newBizForm);
      setIsCreateModalOpen(false);
      setNewBizForm({
        name: '',
        industry: 'other',
        gstin: '',
        phone: '',
        email: '',
        address: '',
        upiId: ''
      });
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error('Failed to create new business:', err);
      alert('Failed to create new business. Please try again.');
    } finally {
      setIsCreatingBusiness(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-heading font-bold tracking-tight text-white">Workspace & Settings</h1>
          <p className="text-xs text-[#9A9C97] mt-1 font-medium">Manage your business profile, tax settings, and active businesses.</p>
        </div>

        <button
          onClick={() => setIsCreateModalOpen(true)}
          className="flex items-center gap-2 bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs px-4 py-2.5 rounded-xl transition-all active:scale-[0.98] shadow-md shadow-[#54D68C]/15"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>Create New Business</span>
        </button>
      </div>

      {savedSuccess && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#54D68C]/15 border border-[#54D68C]/30 text-[#54D68C] text-xs font-bold animate-fadeIn">
          <CheckCircle2 className="w-4 h-4" />
          <span>Business settings updated and saved to database successfully!</span>
        </div>
      )}

      {/* Team Access & RBAC Section */}
      <div className="p-5 rounded-2xl bg-[#141714] border border-white/[0.08] shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#54D68C]/15 border border-[#54D68C]/30 flex items-center justify-center text-[#54D68C] shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-heading font-bold text-sm text-white">Team Members & Role Access</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#54D68C]/10 text-[#54D68C] border border-[#54D68C]/20 font-bold">
                Multi-User Vault
              </span>
            </div>
            <p className="text-xs text-[#9A9C97] mt-0.5">
              Add employees, assign roles (Manager, Accountant, Billing, Storekeeper), and configure granular permissions.
            </p>
          </div>
        </div>

        {canManageTeam ? (
          <Link
            href="/settings/team"
            className="flex items-center gap-2 bg-[#54D68C]/10 hover:bg-[#54D68C]/20 text-[#54D68C] border border-[#54D68C]/30 text-xs font-semibold px-4 py-2.5 rounded-xl transition-all shrink-0 active:scale-[0.98]"
          >
            <span>Manage Team & Roles</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        ) : (
          <span className="text-[11px] font-mono text-zinc-500 py-1.5 px-3 rounded-lg bg-white/[0.03] border border-white/[0.05]">
            Role: <span className="text-white capitalize">{activeBusinessRole?.replace('_', ' ')}</span>
          </span>
        )}
      </div>

      {isOwner && <Link href="/settings/workspace-data"
        className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#141714] p-5 text-sm font-semibold text-white hover:bg-white/5">
        Exports and workspace recovery <ArrowRight className="h-4 w-4 text-emerald-300" />
      </Link>}

      {/* Business Workspace Switcher Cards */}
      {allBusinesses.length > 1 && (
        <div className="p-5 rounded-2xl bg-[#141714] border border-white/[0.08] shadow-md space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-heading font-bold text-sm text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#54D68C]" />
              <span>Your Businesses ({allBusinesses.length})</span>
            </h2>
            <span className="text-[10px] text-[#9A9C97] font-mono">Click to Switch Active Business</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-1">
            {allBusinesses.map((b) => {
              const isCurrent = b.id === currentBusiness?.id;
              const isClinicBiz = isClinicIndustry(b.industry);

              return (
                <button
                  type="button"
                  key={b.id}
                  aria-pressed={isCurrent}
                  onClick={() => !isCurrent && updateCurrentBusiness(b.id)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between text-left ${
                    isCurrent
                      ? 'bg-[#54D68C]/10 border-[#54D68C]/40 shadow-sm'
                      : 'bg-white/[0.02] border-white/[0.06] hover:border-white/20 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-xs text-white truncate">{b.name}</div>
                    {isCurrent && (
                      <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-[#54D68C] text-[#062E1B] font-bold shrink-0">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-3 text-[10px] text-[#9A9C97]">
                    <span className="capitalize">{b.industry || 'General'}</span>
                    {isClinicBiz && (
                      <span className="flex items-center gap-1 text-[#54D68C]">
                        <Stethoscope className="w-3 h-3" />
                        <span>Clinic</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Business Profile Form */}
      <div className="bg-[#141714] rounded-2xl shadow-sm border border-white/[0.08] overflow-hidden">
        <div className="p-6 border-b border-white/[0.06]">
          <h2 className="text-base font-heading font-bold text-white">Active Business Profile</h2>
          <p className="text-xs text-[#9A9C97] mt-0.5 mb-6">Update company branding, contact numbers, and GST tax information.</p>

          <form className="space-y-6" onSubmit={handleSave}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Logo Upload */}
              <div className="space-y-3 md:col-span-2 border-b border-white/[0.06] pb-5">
                <label className="text-[11px] font-mono tracking-wider font-semibold text-[#9A9C97] uppercase">
                  Business Logo
                </label>
                <div className="flex items-center gap-5">
                  <div className="w-16 h-16 rounded-xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-center overflow-hidden shrink-0 shadow-sm">
                    {business?.logoBase64 ? (
                      <img src={business.logoBase64} alt="Logo" className="w-full h-full object-contain" />
                    ) : (
                      <span className="text-[9px] font-mono uppercase text-[#9A9C97] font-semibold">No Logo</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="block w-full text-xs text-[#9A9C97] file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-[10px] file:font-semibold file:uppercase file:bg-[#54D68C]/15 file:text-[#54D68C] hover:file:bg-[#54D68C]/25 file:transition-colors file:cursor-pointer cursor-pointer"
                    />
                    <p className="text-[9px] text-[#7D807B]">Recommended size: 200x200px. PNG or JPG.</p>
                  </div>
                  {business?.logoBase64 && (
                    <button
                      type="button"
                      onClick={() => setBusiness((prev) => ({ ...(prev || {}), logoBase64: undefined } as Business))}
                      className="text-[10px] font-semibold uppercase text-red-400 hover:text-red-300 px-3 py-1.5 bg-red-500/10 rounded-lg transition-colors ml-auto"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              {/* Signature Upload */}
              <div className="space-y-3 md:col-span-2 border-b border-white/[0.06] pb-5">
                <label className="text-[11px] font-mono tracking-wider font-semibold text-[#9A9C97] uppercase">
                  Owner Signature (for Bills & Invoices)
                </label>
                <div className="flex items-center gap-5">
                  <div className="w-28 h-14 rounded-xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-center overflow-hidden shrink-0 shadow-sm">
                    {business?.signatureBase64 ? (
                      <img src={business.signatureBase64} alt="Signature" className="w-full h-full object-contain p-1.5 bg-white" />
                    ) : (
                      <span className="text-[9px] font-mono uppercase text-[#9A9C97] font-semibold">No Sign</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleSignatureUpload}
                      className="block w-full text-xs text-[#9A9C97] file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-[10px] file:font-semibold file:uppercase file:bg-[#54D68C]/15 file:text-[#54D68C] hover:file:bg-[#54D68C]/25 file:transition-colors file:cursor-pointer cursor-pointer"
                    />
                    <p className="text-[9px] text-[#7D807B]">Recommended: Transparent PNG crop of signature.</p>
                  </div>
                  {business?.signatureBase64 && (
                    <button
                      type="button"
                      onClick={() => setBusiness((prev) => ({ ...(prev || {}), signatureBase64: undefined } as Business))}
                      className="text-[10px] font-semibold uppercase text-red-400 hover:text-red-300 px-3 py-1.5 bg-red-500/10 rounded-lg transition-colors ml-auto"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-[#9A9C97] uppercase">Business Name *</label>
                <input
                  value={business?.name || ''}
                  onChange={(e) => setBusiness((prev) => ({ ...(prev || {}), name: e.target.value } as Business))}
                  placeholder="My Business"
                  className="w-full px-3.5 py-2.5 bg-[#0D0F0D] border border-white/[0.08] rounded-xl focus:outline-none focus:border-[#54D68C] text-white text-xs font-medium placeholder:text-[#555] transition-all"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-[#9A9C97] uppercase">Business Tagline (Shown on Invoices)</label>
                <input
                  value={business?.tagline || ''}
                  onChange={(e) => setBusiness((prev) => ({ ...(prev || {}), tagline: e.target.value } as Business))}
                  placeholder="e.g. Quality Solutions Since 2020"
                  className="w-full px-3.5 py-2.5 bg-[#0D0F0D] border border-white/[0.08] rounded-xl focus:outline-none focus:border-[#54D68C] text-white text-xs font-medium placeholder:text-[#555] transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-[#9A9C97] uppercase">Industry Type</label>
                <select
                  value={business?.industry || 'other'}
                  onChange={(e) => setBusiness((prev) => ({ ...(prev || {}), industry: e.target.value } as Business))}
                  className="w-full px-3.5 py-2.5 bg-[#0D0F0D] border border-white/[0.08] rounded-xl focus:outline-none focus:border-[#54D68C] text-white text-xs font-medium transition-all"
                >
                  <option value="other" className="bg-[#141714] text-white">General Business / Other</option>
                  <option value="clinic" className="bg-[#141714] text-white">Clinic & Healthcare Practice (Unlocks Clinic Workspace)</option>
                  <option value="hospital" className="bg-[#141714] text-white">Hospital & Polyclinic (Unlocks Clinic Workspace)</option>
                  <option value="retail" className="bg-[#141714] text-white">Retail & E-commerce</option>
                  <option value="software" className="bg-[#141714] text-white">Software & IT</option>
                  <option value="services" className="bg-[#141714] text-white">Professional Services</option>
                  <option value="manufacturing" className="bg-[#141714] text-white">Manufacturing</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-[#9A9C97] uppercase">GSTIN / Tax ID</label>
                <input
                  value={business?.gstin || ''}
                  onChange={(e) => setBusiness((prev) => ({ ...(prev || {}), gstin: e.target.value } as Business))}
                  placeholder="29XXXXX0000X1Z5"
                  className="w-full px-3.5 py-2.5 bg-[#0D0F0D] border border-white/[0.08] rounded-xl focus:outline-none focus:border-[#54D68C] text-white text-xs font-medium placeholder:text-[#555] uppercase transition-all"
                  maxLength={15}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-[#9A9C97] uppercase">Business Phone</label>
                <input
                  value={business?.phone || ''}
                  onChange={(e) => setBusiness((prev) => ({ ...(prev || {}), phone: e.target.value } as Business))}
                  placeholder="+91 98765 43210"
                  className="w-full px-3.5 py-2.5 bg-[#0D0F0D] border border-white/[0.08] rounded-xl focus:outline-none focus:border-[#54D68C] text-white text-xs font-medium placeholder:text-[#555] transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-[#9A9C97] uppercase">Business Email</label>
                <input
                  type="email"
                  value={business?.email || ''}
                  onChange={(e) => setBusiness((prev) => ({ ...(prev || {}), email: e.target.value } as Business))}
                  placeholder="contact@business.com"
                  className="w-full px-3.5 py-2.5 bg-[#0D0F0D] border border-white/[0.08] rounded-xl focus:outline-none focus:border-[#54D68C] text-white text-xs font-medium placeholder:text-[#555] transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-[#54D68C] uppercase">UPI ID for Dynamic QR Payments</label>
                <input
                  value={business?.upiId || ''}
                  onChange={(e) => setBusiness((prev) => ({ ...(prev || {}), upiId: e.target.value } as Business))}
                  placeholder="merchant@upi / 9876543210@paytm"
                  className="w-full px-3.5 py-2.5 bg-[#54D68C]/5 border border-[#54D68C]/25 rounded-xl focus:outline-none focus:border-[#54D68C] text-[#54D68C] text-xs font-medium placeholder:text-[#54D68C]/40 transition-all"
                />
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <label className="text-[11px] font-mono text-[#9A9C97] uppercase">Registered Physical Address</label>
                <textarea
                  rows={2}
                  value={business?.address || ''}
                  onChange={(e) => setBusiness((prev) => ({ ...(prev || {}), address: e.target.value } as Business))}
                  placeholder="123 Business Park, Tech City"
                  className="w-full px-3.5 py-2.5 bg-[#0D0F0D] border border-white/[0.08] rounded-xl focus:outline-none focus:border-[#54D68C] text-white text-xs font-medium placeholder:text-[#555] resize-none transition-all"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-white/[0.06] flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="flex items-center gap-2 bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs px-5 py-2.5 rounded-xl transition-all shadow-md shadow-[#54D68C]/15 disabled:opacity-70"
              >
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>{isSaving ? 'Saving...' : 'Save Business Profile'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* User Account Info */}
        <div className="p-6 bg-white/[0.01]">
          <h2 className="text-base font-heading font-bold text-white">Administrator Account</h2>
          <p className="text-xs text-[#9A9C97] mt-0.5 mb-4">Your personal login details.</p>
          <Link href="/account" className="inline-block py-3 text-sm text-emerald-300 underline">Account &amp; privacy</Link>

          <div className="max-w-2xl space-y-2 text-xs">
            <div className="flex justify-between items-center py-2.5 border-b border-white/[0.06]">
              <span className="text-[#9A9C97]">Admin Name</span>
              <span className="font-semibold text-white">{profile?.name || 'User'}</span>
            </div>
            <div className="flex justify-between items-center py-2.5 border-b border-white/[0.06]">
              <span className="text-[#9A9C97]">Email Address</span>
              <span className="font-semibold text-white">{profile?.email || 'email@example.com'}</span>
            </div>
            <div className="flex justify-between items-center py-2.5">
              <span className="text-[#9A9C97]">Phone Number</span>
              <span className="font-semibold text-white">{profile?.phone || business?.phone || 'Not set'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Modal: Create New Business */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-lg rounded-2xl bg-[#141714] border border-white/10 shadow-2xl overflow-hidden p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#54D68C]" />
                <h3 className="font-heading font-bold text-base text-white">Create New Business</h3>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#9A9C97] hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateNewBusiness} className="space-y-4 text-xs">
              <div>
                <label className="text-[11px] text-[#9A9C97] block mb-1">Business Name *</label>
                <input
                  type="text"
                  required
                  value={newBizForm.name}
                  onChange={(e) => setNewBizForm({ ...newBizForm, name: e.target.value })}
                  placeholder="e.g. Aarogya Healthcare & Diagnostics"
                  className="w-full bg-[#0D0F0D] border border-white/10 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-[#54D68C]"
                />
              </div>

              <div>
                <label className="text-[11px] text-[#9A9C97] block mb-1">Industry / Category *</label>
                <select
                  value={newBizForm.industry}
                  onChange={(e) => setNewBizForm({ ...newBizForm, industry: e.target.value })}
                  className="w-full bg-[#0D0F0D] border border-white/10 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-[#54D68C]"
                >
                  <option value="other" className="bg-[#141714]">General Business / Other</option>
                  <option value="clinic" className="bg-[#141714]">Clinic & Healthcare Practice (Unlocks Clinic Workspace)</option>
                  <option value="hospital" className="bg-[#141714]">Hospital & Polyclinic (Unlocks Clinic Workspace)</option>
                  <option value="retail" className="bg-[#141714]">Retail & E-commerce</option>
                  <option value="software" className="bg-[#141714]">Software & IT</option>
                  <option value="services" className="bg-[#141714]">Professional Services</option>
                  <option value="manufacturing" className="bg-[#141714]">Manufacturing</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-[#9A9C97] block mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={newBizForm.phone}
                    onChange={(e) => setNewBizForm({ ...newBizForm, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full bg-[#0D0F0D] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#9A9C97] block mb-1">GSTIN (Optional)</label>
                  <input
                    type="text"
                    value={newBizForm.gstin}
                    onChange={(e) => setNewBizForm({ ...newBizForm, gstin: e.target.value })}
                    placeholder="15-digit GSTIN"
                    maxLength={15}
                    className="w-full bg-[#0D0F0D] border border-white/10 rounded-xl px-3 py-2 text-white uppercase focus:outline-none focus:border-[#54D68C]"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] text-[#9A9C97] block mb-1">Physical Address</label>
                <input
                  type="text"
                  value={newBizForm.address}
                  onChange={(e) => setNewBizForm({ ...newBizForm, address: e.target.value })}
                  placeholder="Shop / Facility Address"
                  className="w-full bg-[#0D0F0D] border border-white/10 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                />
              </div>

              <div>
                <label className="text-[11px] text-[#54D68C] block mb-1">UPI ID (VPA) for QR Payments</label>
                <input
                  type="text"
                  value={newBizForm.upiId}
                  onChange={(e) => setNewBizForm({ ...newBizForm, upiId: e.target.value })}
                  placeholder="merchant@upi"
                  className="w-full bg-[#54D68C]/5 border border-[#54D68C]/25 rounded-xl px-3.5 py-2 text-[#54D68C] focus:outline-none focus:border-[#54D68C]"
                />
              </div>

              <div className="flex gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="w-1/3 py-2.5 rounded-xl border border-white/10 text-white font-medium hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingBusiness || !newBizForm.name.trim()}
                  className="w-2/3 py-2.5 rounded-xl bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold transition-all shadow-md disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isCreatingBusiness ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4 stroke-[3]" />}
                  <span>{isCreatingBusiness ? 'Creating & Storing...' : 'Save & Activate Business'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
