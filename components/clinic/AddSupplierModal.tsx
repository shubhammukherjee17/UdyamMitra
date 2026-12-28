'use client';

import { useState } from 'react';
import { X, Truck, CheckCircle2 } from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';

interface AddSupplierModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AddSupplierModal({ isOpen, onClose }: AddSupplierModalProps) {
  const { addSupplier } = useClinicStore();

  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [outstandingBalance, setOutstandingBalance] = useState<number | string>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) {
      alert('Supplier name and phone are required');
      return;
    }

    setIsSubmitting(true);
    try {
      await addSupplier({
        name: name.trim(),
        contactPerson: contactPerson.trim() || undefined,
        phone: phone.trim(),
        email: email.trim() || 'vendor@pharma.in',
        gstin: gstin.trim() || undefined,
        address: address.trim() || 'Delhi NCR',
        outstandingBalance: Number(outstandingBalance) || 0
      });
      onClose();
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error(err);
      alert('Failed to add supplier');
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
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-sm text-white">Add Medical Supplier / Vendor</h3>
              <p className="text-[11px] text-[#9A9C97]">Wholesale pharma distributor profile</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#9A9C97] hover:text-white rounded-full">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Company / Supplier Name *</label>
            <input
              type="text"
              placeholder="e.g. ABC Medical Suppliers Pvt Ltd"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Contact Person</label>
              <input
                type="text"
                placeholder="e.g. Harish Mehta"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Phone Number *</label>
              <input
                type="text"
                placeholder="+91 98110 99887"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">GSTIN Number</label>
              <input
                type="text"
                placeholder="07AABCA1234F1Z9"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Opening Payable Balance (₹)</label>
              <input
                type="number"
                min="0"
                placeholder="0"
                value={outstandingBalance}
                onChange={(e) => setOutstandingBalance(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 font-mono text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Email</label>
            <input
              type="email"
              placeholder="orders@abcmedsupply.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
            />
          </div>

          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Office / Warehouse Address</label>
            <input
              type="text"
              placeholder="Plot No., Industrial Area, City"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
            />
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
              <span>{isSubmitting ? 'Adding...' : 'Add Supplier'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
