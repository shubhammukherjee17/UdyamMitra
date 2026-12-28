'use client';

import { useState } from 'react';
import { X, Stethoscope, CheckCircle2 } from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';

interface AddDoctorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AddDoctorModal({ isOpen, onClose }: AddDoctorModalProps) {
  const { addDoctor } = useClinicStore();

  const [name, setName] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [regNo, setRegNo] = useState('');
  const [consultationFee, setConsultationFee] = useState<number | string>(500);
  const [commissionPercentage, setCommissionPercentage] = useState<number | string>(70);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !specialization.trim()) {
      setError('Doctor name and specialization are required.');
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);
    setError('');
    try {
      await addDoctor({
        name: name.trim(),
        specialization: specialization.trim(),
        regNo: regNo.trim() || `MCI-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`,
        consultationFee: consultationFee === '' ? 0 : Number(consultationFee),
        commissionPercentage: commissionPercentage === '' ? 0 : Number(commissionPercentage),
        phone: phone.trim() || '+91 98000 00000',
        email: email.trim() || 'doctor@clinic.in',
        isActive: true
      });
      onClose();
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error(err);
      setError('Could not add the doctor. Try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#171916] border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-[#1c1f1a]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#54D68C]/15 text-[#54D68C] flex items-center justify-center">
              <Stethoscope className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-sm text-white">Add Doctor / Provider</h3>
              <p className="text-[11px] text-[#9A9C97]">Configure fees and revenue share</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#9A9C97] hover:text-white rounded-full">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && <p role="alert" className="text-red-300">{error}</p>}
          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Doctor Full Name *</label>
            <input
              type="text"
              placeholder="e.g. Dr. Ananya Singh"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Specialization *</label>
              <input
                type="text"
                placeholder="e.g. General Physician, Cardiology"
                value={specialization}
                onChange={(e) => setSpecialization(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Medical Reg. Number</label>
              <input
                type="text"
                placeholder="e.g. MCI-2018-84729"
                value={regNo}
                onChange={(e) => setRegNo(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Default Consultation Fee (₹)</label>
              <input
                type="number"
                min="0"
                placeholder="0"
                value={consultationFee}
                onChange={(e) => setConsultationFee(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 font-mono text-white font-bold focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Doctor Payout Share (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                placeholder="0"
                value={commissionPercentage}
                onChange={(e) => setCommissionPercentage(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 font-mono text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Phone Number</label>
              <input
                type="text"
                placeholder="+91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Email</label>
              <input
                type="email"
                placeholder="doctor@clinic.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-[#9A9C97] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-full bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs shadow-md transition-all flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? 'Adding...' : 'Add Doctor'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
