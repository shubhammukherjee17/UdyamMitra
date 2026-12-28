'use client';

import { useState } from 'react';
import { X, Activity, CheckCircle2 } from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicServiceCategory } from '@/types/clinic';

interface AddServiceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const serviceCategories: ClinicServiceCategory[] = [
  'Consultation',
  'Procedure',
  'Diagnostics',
  'Dressing',
  'Nursing',
  'Pharmacy',
  'Other'
];

export function AddServiceModal({ isOpen, onClose }: AddServiceModalProps) {
  const { addService, doctors } = useClinicStore();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<ClinicServiceCategory>('Diagnostics');
  const [defaultPrice, setDefaultPrice] = useState<number | string>(300);
  const [taxRate, setTaxRate] = useState<number>(0);
  const [doctorId, setDoctorId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Service name is required.');
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);
    setError('');
    try {
      const doc = doctors.find((d) => d.id === doctorId);
      await addService({
        name: name.trim(),
        category,
        defaultPrice: defaultPrice === '' ? 0 : Number(defaultPrice),
        taxRate: Number(taxRate) || 0,
        ...(doc ? { doctorId: doc.id, doctorName: doc.name } : {}),
        isActive: true
      });
      onClose();
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error(err);
      setError('Could not add the service. Try again.');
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
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-sm text-white">Add Clinic Service</h3>
              <p className="text-[11px] text-[#9A9C97]">Set standard tariff rates & GST slabs</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#9A9C97] hover:text-white rounded-full">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && <p role="alert" className="text-red-300">{error}</p>}
          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Service Name *</label>
            <input
              type="text"
              placeholder="e.g. Lipid Profile, Ultrasonic Nebulization"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Service Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ClinicServiceCategory)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                {serviceCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Doctor Association</label>
              <select
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                <option value="">Any / Clinic General</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Standard Rate (₹) *</label>
              <input
                type="number"
                min="0"
                placeholder="0"
                value={defaultPrice}
                onChange={(e) => setDefaultPrice(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 font-mono text-white font-bold focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">GST Tax Rate</label>
              <select
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                <option value="0">0% (Healthcare Exempt)</option>
                <option value="5">5%</option>
                <option value="12">12%</option>
                <option value="18">18%</option>
              </select>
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
              <span>{isSubmitting ? 'Adding...' : 'Add Service'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
