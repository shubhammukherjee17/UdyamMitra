'use client';

import { useState } from 'react';
import {
  Settings,
  Building2,
  QrCode,
  ShieldCheck,
  CheckCircle2,
  FileText,
  Save
} from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { usePermission } from '@/hooks/useAuth';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { ClinicRole } from '@/types/clinic';

export default function ClinicSettingsPage() {
  const { settings, updateSettings } = useClinicStore();
  const canEdit = usePermission('clinic', 'edit');

  const [clinicName, setClinicName] = useState(settings.clinicName || '');
  const [doctorInCharge, setDoctorInCharge] = useState(settings.doctorInCharge || '');
  const [tagline, setTagline] = useState(settings.tagline || '');
  const [regNumber, setRegNumber] = useState(settings.regNumber || '');
  const [address, setAddress] = useState(settings.address || '');
  const [phone, setPhone] = useState(settings.phone || '');
  const [email, setEmail] = useState(settings.email || '');
  const [gstin, setGstin] = useState(settings.gstin || '');
  const [billPrefix, setBillPrefix] = useState(settings.billPrefix || 'CLN');
  const [upiId, setUpiId] = useState(settings.upiId || '');
  const [termsAndConditions, setTermsAndConditions] = useState(settings.termsAndConditions || '');
  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const [loadedSettings, setLoadedSettings] = useState(settings);
  if (settings !== loadedSettings) {
    setLoadedSettings(settings);
    setClinicName(settings.clinicName || '');
    setDoctorInCharge(settings.doctorInCharge || '');
    setTagline(settings.tagline || '');
    setRegNumber(settings.regNumber || '');
    setAddress(settings.address || '');
    setPhone(settings.phone || '');
    setEmail(settings.email || '');
    setGstin(settings.gstin || '');
    setBillPrefix(settings.billPrefix || 'CLN');
    setUpiId(settings.upiId || '');
    setTermsAndConditions(settings.termsAndConditions || '');
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || isSaving) return;
    setIsSaved(false);
    setIsSaving(true);
    setError('');
    try {
      await updateSettings({ clinicName, doctorInCharge, tagline, regNumber, address, phone, email, gstin, billPrefix, upiId, termsAndConditions });
      setIsSaved(true);
    } catch {
      setError('Could not save clinic settings. Check your connection and access, then try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
        <div>
          <h2 className="font-heading font-bold text-lg text-white">Clinic Configuration & Identity</h2>
          <p className="text-xs text-[#9A9C97]">Set clinic branding, invoice headers, UPI QR payment receiver, and staff roles</p>
        </div>

        {isSaved && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#54D68C]/20 text-[#54D68C] text-xs font-bold border border-[#54D68C]/30 animate-pulse">
            <CheckCircle2 className="w-4 h-4" />
            <span>Settings Saved Successfully!</span>
          </div>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <form onSubmit={handleSave} onChange={() => setIsSaved(false)}>
        <fieldset disabled={!canEdit || isSaving} className="space-y-6">
        {/* Section 1: Clinic Profile & Invoice Header */}
        <div className="p-6 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg space-y-4">
          <h3 className="font-heading font-bold text-sm text-white flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#54D68C]" />
            <span>Clinic Identity & Bill Header Details</span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label htmlFor="clinic-name" className="text-[11px] text-[#9A9C97] block mb-1">Clinic / Polyclinic Name *</label>
              <input
                id="clinic-name"
                type="text"
                value={clinicName}
                onChange={(e) => setClinicName(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white font-medium focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Medical Director / Doctor In-Charge</label>
              <input
                type="text"
                value={doctorInCharge}
                onChange={(e) => setDoctorInCharge(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="text-[11px] text-[#9A9C97] block mb-1">Tagline / Sub-header</label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="text-[11px] text-[#9A9C97] block mb-1">Clinic Physical Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Clinic Phone / Hotline</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Clinic Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Financial, GST & UPI Configuration */}
        <div className="p-6 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg space-y-4">
          <h3 className="font-heading font-bold text-sm text-white flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#FFB871]" />
            <span>Tax GSTIN, Invoice Prefix & UPI Payment QR Setup</span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Clinic GSTIN</label>
              <input
                type="text"
                placeholder="07AAAAA1234A1Z5"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-[#54D68C]"
              />
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Bill Serial Prefix</label>
              <input
                type="text"
                value={billPrefix}
                onChange={(e) => setBillPrefix(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-[#54D68C]"
              />
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">UPI ID (For Print Receipt QR)</label>
              <input
                type="text"
                placeholder="clinic@bankupi"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-[#54D68C]"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="text-[11px] text-[#9A9C97] block mb-1">Bill Terms, Notes & Disclaimers</label>
            <textarea
              rows={3}
              value={termsAndConditions}
              onChange={(e) => setTermsAndConditions(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-lg p-3 text-white focus:outline-none focus:border-[#54D68C]"
            />
          </div>
        </div>

        {/* Save Button */}
        <div className="flex justify-end">
          <button
            type="submit"
            className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs shadow-lg transition-all active:scale-[0.98]"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Saving...' : 'Save Clinic Settings'}</span>
          </button>
        </div>
        </fieldset>
      </form>
    </div>
  );
}
