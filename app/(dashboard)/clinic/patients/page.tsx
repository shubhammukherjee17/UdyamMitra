'use client';

import { useState, useMemo } from 'react';
import {
  Users,
  UserPlus,
  Search,
  Phone,
  Mail,
  MapPin,
  Calendar,
  IndianRupee,
  Receipt,
  ClockAlert,
  ChevronRight,
  X,
  Plus
} from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { clinicNetPaid } from '@/lib/clinic/settlement';
import { usePermission } from '@/hooks/useAuth';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { AddPatientModal } from '@/components/clinic/AddPatientModal';
import { CreateBillModal } from '@/components/clinic/CreateBillModal';
import { BillReceiptModal } from '@/components/clinic/BillReceiptModal';
import { Patient, ClinicBill } from '@/types/clinic';

export default function ClinicPatientsPage() {
  const canEdit = usePermission('clinic', 'edit');
  const { patients, bills } = useClinicStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [isAddPatientOpen, setIsAddPatientOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [isNewBillOpen, setIsNewBillOpen] = useState(false);
  const [selectedReceiptBill, setSelectedReceiptBill] = useState<ClinicBill | null>(null);

  // Filtered patients
  const filteredPatients = useMemo(() => {
    if (!searchQuery.trim()) return patients;
    const q = searchQuery.toLowerCase();
    return patients.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.phone.includes(q) ||
        p.uhid.toLowerCase().includes(q) ||
        (p.email && p.email.toLowerCase().includes(q))
    );
  }, [patients, searchQuery]);

  // Selected patient bills
  const patientBills = useMemo(() => {
    if (!selectedPatient) return [];
    return bills.filter(
      (b) => b.patientId === selectedPatient.id
    );
  }, [bills, selectedPatient]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav onOpenNewBill={() => setIsNewBillOpen(true)} />

      {/* Header & Stats Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
        <div>
          <h2 className="font-heading font-bold text-lg text-white">Patient Billing Directory</h2>
          <p className="text-xs text-[#9A9C97]">Manage patient profiles, transaction ledgers and contact records</p>
        </div>

        {canEdit && <button
          onClick={() => setIsAddPatientOpen(true)}
          className="flex items-center gap-1.5 bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs px-4 py-2 rounded-full transition-all shadow-md"
        >
          <UserPlus className="w-4 h-4 stroke-[3]" />
          <span>Register Patient</span>
        </button>}
      </div>

      {/* Search and Table Grid */}
      <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#9A9C97] absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search by patient name, phone number, or UHID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-[#75777F] focus:outline-none focus:border-[#54D68C]"
            />
          </div>
          <span className="text-xs text-[#9A9C97] font-mono">{filteredPatients.length} patients registered</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                <th className="py-3 px-3 font-semibold">UHID</th>
                <th className="py-3 px-3 font-semibold">Patient Name</th>
                <th className="py-3 px-3 font-semibold">Contact Info</th>
                <th className="py-3 px-3 font-semibold">Demographics</th>
                <th className="py-3 px-3 font-semibold text-right">Lifetime Spend</th>
                <th className="py-3 px-3 font-semibold text-right">Outstanding</th>
                <th className="py-3 px-3 font-semibold text-center">Last Visit</th>
                <th className="py-3 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filteredPatients.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-xs text-[#9A9C97]">
                    No patient records found matching search
                  </td>
                </tr>
              ) : (
                filteredPatients.map((patient) => (
                  <tr key={patient.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-[#54D68C]">{patient.uhid}</td>
                    <td className="py-3 px-3">
                      <button
                        onClick={() => setSelectedPatient(patient)}
                        className="font-medium text-white hover:text-[#54D68C] hover:underline text-left block"
                      >
                        {patient.name}
                      </button>
                      {patient.gstin && (
                        <span className="text-[10px] text-[#9A9C97] block">GST: {patient.gstin}</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-[#9A9C97]">
                      <div>{patient.phone}</div>
                      {patient.email && <div className="text-[10px]">{patient.email}</div>}
                    </td>
                    <td className="py-3 px-3 text-[#9A9C97]">
                      {patient.age} yrs • {patient.gender} • {patient.bloodGroup}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-white">
                      ₹{(patient.totalSpent || 0).toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold">
                      <span className={(patient.outstandingBalance || 0) > 0 ? 'text-[#FFB871]' : 'text-[#54D68C]'}>
                        ₹{(patient.outstandingBalance || 0).toFixed(2)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center text-[#9A9C97]">
                      {patient.lastVisitDate
                        ? new Date(patient.lastVisitDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
                        : 'New'}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={() => setSelectedPatient(patient)}
                        className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-white text-[11px] font-medium transition-colors"
                      >
                        View Profile
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Patient Profile Drawer Modal */}
      {selectedPatient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-[#171916] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-[#1c1f1a]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#54D68C]/15 text-[#54D68C] flex items-center justify-center font-bold text-base">
                  {selectedPatient.name.charAt(0)}
                </div>
                <div>
                  <h3 className="font-heading font-bold text-base text-white">{selectedPatient.name}</h3>
                  <p className="text-xs text-[#9A9C97] font-mono">{selectedPatient.uhid} • {selectedPatient.phone}</p>
                </div>
              </div>
              <button onClick={() => setSelectedPatient(null)} className="p-1.5 text-[#9A9C97] hover:text-white rounded-full">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs layout-scrollbar">
              {/* Info Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-black/30 border border-white/5">
                <div>
                  <span className="text-[#9A9C97] block">Age & Gender</span>
                  <strong className="text-white">{selectedPatient.age} yrs, {selectedPatient.gender}</strong>
                </div>
                <div>
                  <span className="text-[#9A9C97] block">Blood Group</span>
                  <strong className="text-white">{selectedPatient.bloodGroup}</strong>
                </div>
                <div>
                  <span className="text-[#9A9C97] block">Total Spent</span>
                  <strong className="text-[#54D68C] font-mono">₹{(selectedPatient.totalSpent || 0).toFixed(2)}</strong>
                </div>
                <div>
                  <span className="text-[#9A9C97] block">Due Balance</span>
                  <strong className="text-[#FFB871] font-mono">₹{(selectedPatient.outstandingBalance || 0).toFixed(2)}</strong>
                </div>
              </div>

              {/* Address & Allergies */}
              <div className="space-y-2 text-[#9A9C97]">
                {selectedPatient.address && (
                  <div><strong className="text-white">Address:</strong> {selectedPatient.address}</div>
                )}
                {selectedPatient.allergies && selectedPatient.allergies.length > 0 && (
                  <div>
                    <strong className="text-white">Known Allergies:</strong>{' '}
                    <span className="text-red-300">{selectedPatient.allergies.join(', ')}</span>
                  </div>
                )}
                {selectedPatient.chronicConditions && selectedPatient.chronicConditions.length > 0 && (
                  <div>
                    <strong className="text-white">Chronic History:</strong>{' '}
                    <span>{selectedPatient.chronicConditions.join(', ')}</span>
                  </div>
                )}
              </div>

              {/* Billing History Section */}
              <div>
                <h4 className="font-heading font-bold text-sm text-white mb-2 flex items-center gap-1.5">
                  <Receipt className="w-4 h-4 text-[#54D68C]" />
                  <span>Patient Billing & Receipt History</span>
                </h4>

                {patientBills.length === 0 ? (
                  <div className="text-center py-6 text-[#9A9C97] bg-black/20 rounded-xl border border-white/5">
                    No prior bills recorded for this patient.
                  </div>
                ) : (
                  <div className="border border-white/[0.08] rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                          <th className="p-2.5">Bill #</th>
                          <th className="p-2.5">Date</th>
                          <th className="p-2.5">Doctor</th>
                          <th className="p-2.5 text-right">Total</th>
                          <th className="p-2.5 text-right">Paid</th>
                          <th className="p-2.5 text-center">Status</th>
                          <th className="p-2.5 text-right">Receipt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {patientBills.map((b) => (
                          <tr key={b.id}>
                            <td className="p-2.5 font-mono font-bold text-white">{b.billNumber}</td>
                            <td className="p-2.5 text-[#9A9C97]">{new Date(b.date).toLocaleDateString()}</td>
                            <td className="p-2.5 text-[#9A9C97]">{b.doctorName}</td>
                            <td className="p-2.5 text-right font-mono font-bold text-white">₹{b.grandTotal.toFixed(2)}</td>
                            <td className="p-2.5 text-right font-mono text-[#54D68C]">₹{clinicNetPaid(b).toFixed(2)}</td>
                            <td className="p-2.5 text-center">
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-white/5 text-white">
                                {b.paymentStatus}
                              </span>
                            </td>
                            <td className="p-2.5 text-right">
                              <button
                                onClick={() => setSelectedReceiptBill(b)}
                                className="text-[11px] text-[#54D68C] hover:underline"
                              >
                                View Receipt
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between px-6 py-3 border-t border-white/[0.08] bg-[#1c1f1a]">
              <span className="text-[11px] text-[#9A9C97]">Registration Date: {new Date(selectedPatient.createdAt).toLocaleDateString()}</span>
              {canEdit && <button
                onClick={() => {
                  setSelectedPatient(null);
                  setIsNewBillOpen(true);
                }}
                className="px-4 py-1.5 rounded-full bg-[#54D68C] text-[#062E1B] font-heading font-bold text-xs shadow-md"
              >
                + New Bill for Patient
              </button>}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <AddPatientModal isOpen={isAddPatientOpen} onClose={() => setIsAddPatientOpen(false)} />
      <CreateBillModal
        isOpen={isNewBillOpen}
        onClose={() => setIsNewBillOpen(false)}
        onBillCreated={(bill) => setSelectedReceiptBill(bill)}
      />
      <BillReceiptModal
        bill={selectedReceiptBill}
        isOpen={!!selectedReceiptBill}
        onClose={() => setSelectedReceiptBill(null)}
      />
    </div>
  );
}
