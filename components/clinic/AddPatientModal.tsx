'use client';

import { useState } from 'react';
import { X, UserPlus, CheckCircle2 } from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { Gender, BloodGroup } from '@/types/clinic';

interface AddPatientModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AddPatientModal({ isOpen, onClose }: AddPatientModalProps) {
  const { addPatient } = useClinicStore();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [age, setAge] = useState<number | string>(30);
  const [gender, setGender] = useState<Gender>('Male');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>('B+');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [allergies, setAllergies] = useState('');
  const [chronicConditions, setChronicConditions] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) {
      setError('Patient name and phone are required.');
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);
    setError('');
    try {
      const uhid = `UHID-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
      await addPatient({
        uhid,
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        age: age === '' ? 0 : Number(age),
        gender,
        bloodGroup,
        address: address.trim(),
        gstin: gstin.trim(),
        allergies: allergies ? allergies.split(',').map((s) => s.trim()) : [],
        chronicConditions: chronicConditions ? chronicConditions.split(',').map((s) => s.trim()) : [],
        notes: notes.trim()
      });
      onClose();
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error(err);
      setError('Could not register the patient. Try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-[#171916] border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-[#1c1f1a]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#54D68C]/15 text-[#54D68C] flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-sm text-white">Register New Patient</h3>
              <p className="text-[11px] text-[#9A9C97]">Billing and contact profile</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#9A9C97] hover:text-white rounded-full">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && <p role="alert" className="text-red-300">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Full Name *</label>
              <input
                type="text"
                placeholder="e.g. Rahul Sharma"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Phone Number *</label>
              <input
                type="text"
                placeholder="+91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Age</label>
              <input
                type="number"
                min="0"
                max="120"
                placeholder="Age"
                value={age}
                onChange={(e) => setAge(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Gender</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Blood Group</label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value as BloodGroup)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'].map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Email (Optional)</label>
              <input
                type="email"
                placeholder="patient@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">GSTIN (Optional B2B)</label>
              <input
                type="text"
                placeholder="07AAAAA0000A1Z5"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Residential Address</label>
            <input
              type="text"
              placeholder="Flat / Street / Locality / City"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Known Allergies (Comma separated)</label>
              <input
                type="text"
                placeholder="e.g. Penicillin, Sulfa"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Chronic Conditions</label>
              <input
                type="text"
                placeholder="e.g. Diabetes, Hypertension"
                value={chronicConditions}
                onChange={(e) => setChronicConditions(e.target.value)}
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
              <span>{isSubmitting ? 'Registering...' : 'Register Patient'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
