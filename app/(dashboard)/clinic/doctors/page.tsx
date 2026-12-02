'use client';

import { useState } from 'react';
import {
  UserCheck,
  Stethoscope,
  Activity,
  Plus,
  IndianRupee,
  Percent,
  Phone,
  Mail,
  Trash2,
  Edit2,
  CheckCircle2
} from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { usePermission } from '@/hooks/useAuth';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { AddDoctorModal } from '@/components/clinic/AddDoctorModal';
import { AddServiceModal } from '@/components/clinic/AddServiceModal';

export default function ClinicDoctorsPage() {
  const canEdit = usePermission('clinic', 'edit');
  const { doctors, services, deleteDoctor, deleteService } = useClinicStore();

  const [activeTab, setActiveTab] = useState<'doctors' | 'services'>('doctors');
  const [isAddDoctorOpen, setIsAddDoctorOpen] = useState(false);
  const [isAddServiceOpen, setIsAddServiceOpen] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  async function removeRecord(remove: (id: string) => Promise<void>, id: string) {
    setDeleteError('');
    try {
      await remove(id);
    } catch {
      setDeleteError('Could not delete the record. Check your connection and access, then try again.');
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav />

      {/* Tabs Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
        <div className="flex items-center gap-3">
          <div className="flex p-1 bg-black/40 border border-white/10 rounded-xl">
            <button
              onClick={() => setActiveTab('doctors')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'doctors'
                  ? 'bg-[#54D68C] text-[#062E1B] shadow-sm'
                  : 'text-[#9A9C97] hover:text-white'
              }`}
            >
              <Stethoscope className="w-4 h-4" />
              <span>Doctors & Providers ({doctors.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('services')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'services'
                  ? 'bg-[#54D68C] text-[#062E1B] shadow-sm'
                  : 'text-[#9A9C97] hover:text-white'
              }`}
            >
              <Activity className="w-4 h-4" />
              <span>Tariff & Services Catalog ({services.length})</span>
            </button>
          </div>
        </div>

        {canEdit && <div>
          {activeTab === 'doctors' ? (
            <button
              onClick={() => setIsAddDoctorOpen(true)}
              className="flex items-center gap-1.5 bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs px-4 py-2 rounded-full transition-all shadow-md"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Add Doctor</span>
            </button>
          ) : (
            <button
              onClick={() => setIsAddServiceOpen(true)}
              className="flex items-center gap-1.5 bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs px-4 py-2 rounded-full transition-all shadow-md"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Add Service / Procedure</span>
            </button>
          )}
        </div>}
      </div>
      {deleteError && <p role="alert" className="text-sm text-red-300">{deleteError}</p>}

      {/* Tab 1: Doctors Grid */}
      {activeTab === 'doctors' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {doctors.map((doc) => (
            <div
              key={doc.id}
              className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg flex flex-col justify-between space-y-4 relative overflow-hidden"
            >
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#54D68C]/15 border border-[#54D68C]/30 text-[#54D68C] flex items-center justify-center font-bold">
                      <Stethoscope className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-heading font-bold text-sm text-white">{doc.name}</h3>
                      <p className="text-[11px] text-[#54D68C]">{doc.specialization}</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-[#9A9C97]">
                    {doc.regNo}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-white/5 text-xs">
                  <div className="p-2 rounded-lg bg-black/30 border border-white/5">
                    <span className="text-[10px] text-[#9A9C97] block">Consultation Fee</span>
                    <strong className="font-mono text-white text-sm">₹{doc.consultationFee}</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-black/30 border border-white/5">
                    <span className="text-[10px] text-[#9A9C97] block">Doctor Share</span>
                    <strong className="font-mono text-[#FFB871] text-sm">{doc.commissionPercentage}%</strong>
                  </div>
                </div>

                <div className="mt-3 space-y-1 text-xs text-[#9A9C97]">
                  <div className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" />
                    <span>{doc.phone}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5" />
                    <span>{doc.email}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-white/5 text-[11px]">
                <span className="text-[#9A9C97]">
                  Total Consults: <strong className="text-white font-mono">{doc.totalConsultations || 0}</strong>
                </span>
                {canEdit && <button
                  onClick={() => void removeRecord(deleteDoctor, doc.id)}
                  className="text-red-400 hover:text-red-300 p-1 hover:bg-red-500/10 rounded transition-colors"
                  title="Delete Doctor"
                >
                  <Trash2 className="w-4 h-4" />
                </button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 2: Services / Tariff Catalog Table */}
      {activeTab === 'services' && (
        <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-heading font-bold text-sm text-white">Clinic Services & Tariffs</h3>
              <p className="text-[11px] text-[#9A9C97]">Standard rate cards, procedures and diagnostics</p>
            </div>
            <span className="text-xs text-[#9A9C97] font-mono">{services.length} services</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                  <th className="py-3 px-3 font-semibold">Service Name</th>
                  <th className="py-3 px-3 font-semibold">Category</th>
                  <th className="py-3 px-3 font-semibold">Doctor Assigned</th>
                  <th className="py-3 px-3 font-semibold text-center">Tax Slab</th>
                  <th className="py-3 px-3 font-semibold text-right">Default Rate (₹)</th>
                  <th className="py-3 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {services.map((srv) => (
                  <tr key={srv.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-3 font-medium text-white">{srv.name}</td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] text-[#9A9C97]">
                        {srv.category}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[#9A9C97]">{srv.doctorName || 'Any / All Doctors'}</td>
                    <td className="py-3 px-3 text-center">
                      <span className="font-mono text-[11px] text-white">
                        {srv.taxRate === 0 ? '0% (Exempt)' : `${srv.taxRate}%`}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-[#54D68C] text-sm">
                      ₹{srv.defaultPrice.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {canEdit && <button
                        onClick={() => void removeRecord(deleteService, srv.id)}
                        className="text-[#9A9C97] hover:text-red-400 p-1 hover:bg-red-500/10 rounded transition-colors"
                        title="Delete Service"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modals */}
      <AddDoctorModal isOpen={isAddDoctorOpen} onClose={() => setIsAddDoctorOpen(false)} />
      <AddServiceModal isOpen={isAddServiceOpen} onClose={() => setIsAddServiceOpen(false)} />
    </div>
  );
}
