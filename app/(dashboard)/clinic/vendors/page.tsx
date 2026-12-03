'use client';

import { useState } from 'react';
import {
  Truck,
  Plus,
  IndianRupee,
  Phone,
  Mail,
  Receipt,
  Search,
  CheckCircle2,
  ClockAlert
} from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { usePermission } from '@/hooks/useAuth';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { AddSupplierModal } from '@/components/clinic/AddSupplierModal';
import { PurchaseBillModal } from '@/components/clinic/PurchaseBillModal';

export default function ClinicVendorsPage() {
  const canEdit = usePermission('clinic', 'edit');
  const { suppliers, purchaseBills } = useClinicStore();

  const [activeTab, setActiveTab] = useState<'suppliers' | 'purchases'>('suppliers');
  const [isAddSupplierOpen, setIsAddSupplierOpen] = useState(false);
  const [isPurchaseOpen, setIsPurchaseOpen] = useState(false);

  const totalPayables = suppliers.reduce((sum, s) => sum + s.outstandingBalance, 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav />

      {/* Header & KPI */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
        <div className="flex items-center gap-3">
          <div className="flex p-1 bg-black/40 border border-white/10 rounded-xl">
            <button
              onClick={() => setActiveTab('suppliers')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'suppliers'
                  ? 'bg-[#54D68C] text-[#062E1B] shadow-sm'
                  : 'text-[#9A9C97] hover:text-white'
              }`}
            >
              <Truck className="w-4 h-4" />
              <span>Suppliers ({suppliers.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('purchases')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'purchases'
                  ? 'bg-[#54D68C] text-[#062E1B] shadow-sm'
                  : 'text-[#9A9C97] hover:text-white'
              }`}
            >
              <Receipt className="w-4 h-4" />
              <span>Purchase Invoices ({purchaseBills.length})</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right mr-2 hidden sm:block">
            <span className="text-[10px] text-[#9A9C97] uppercase tracking-wider block">Total Vendor Payables</span>
            <span className="font-mono text-sm font-bold text-[#FFB871]">₹{totalPayables.toFixed(2)}</span>
          </div>

          {activeTab === 'suppliers' ? (
            <button
              disabled={!canEdit}
              onClick={() => setIsAddSupplierOpen(true)}
              className="flex items-center gap-1.5 bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs px-4 py-2 rounded-full transition-all shadow-md"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Add Supplier</span>
            </button>
          ) : (
            <button
              disabled={!canEdit}
              onClick={() => setIsPurchaseOpen(true)}
              className="flex items-center gap-1.5 bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs px-4 py-2 rounded-full transition-all shadow-md"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Record Purchase Bill</span>
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Suppliers Directory */}
      {activeTab === 'suppliers' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {suppliers.map((sup) => (
            <div
              key={sup.id}
              className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#FFB871]/15 border border-[#FF8A34]/30 text-[#FFB871] flex items-center justify-center font-bold">
                      <Truck className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-heading font-bold text-sm text-white">{sup.name}</h3>
                      <p className="text-[11px] text-[#9A9C97]">Contact: {sup.contactPerson || 'Vendor Rep'}</p>
                    </div>
                  </div>
                </div>

                {sup.gstin && (
                  <div className="mt-3 text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-[#9A9C97] inline-block">
                    GSTIN: {sup.gstin}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-white/5 text-xs">
                  <div className="p-2 rounded-lg bg-black/30 border border-white/5">
                    <span className="text-[10px] text-[#9A9C97] block">Total Purchases</span>
                    <strong className="font-mono text-white text-sm">₹{(sup.totalPurchases ?? 0).toFixed(2)}</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-black/30 border border-white/5">
                    <span className="text-[10px] text-[#9A9C97] block">Payable Balance</span>
                    <strong className="font-mono text-[#FFB871] text-sm">₹{(sup.outstandingBalance ?? 0).toFixed(2)}</strong>
                  </div>
                </div>

                <div className="mt-3 space-y-1 text-xs text-[#9A9C97]">
                  <div className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" />
                    <span>{sup.phone}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5" />
                    <span>{sup.email}</span>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-white/5 text-[11px] text-[#9A9C97] truncate">
                {sup.address}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 2: Purchase Invoices Table */}
      {activeTab === 'purchases' && (
        <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-heading font-bold text-sm text-white">Supplier Purchase Invoices</h3>
              <p className="text-[11px] text-[#9A9C97]">Input tax credit records and stock deliveries</p>
            </div>
            <span className="text-xs text-[#9A9C97] font-mono">{purchaseBills.length} purchase bills</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                  <th className="py-3 px-3 font-semibold">Invoice #</th>
                  <th className="py-3 px-3 font-semibold">Date</th>
                  <th className="py-3 px-3 font-semibold">Supplier</th>
                  <th className="py-3 px-3 font-semibold">Items Count</th>
                  <th className="py-3 px-3 font-semibold text-right">Tax (ITC)</th>
                  <th className="py-3 px-3 font-semibold text-right">Grand Total (₹)</th>
                  <th className="py-3 px-3 font-semibold text-right">Amount Paid</th>
                  <th className="py-3 px-3 font-semibold text-right">Balance Due</th>
                  <th className="py-3 px-3 font-semibold text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {purchaseBills.map((pb) => (
                  <tr key={pb.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-white">{pb.invoiceNumber}</td>
                    <td className="py-3 px-3 text-[#9A9C97]">{new Date(pb.invoiceDate).toLocaleDateString()}</td>
                    <td className="py-3 px-3 font-medium text-white">{pb.supplierName}</td>
                    <td className="py-3 px-3 text-[#9A9C97]">{pb.items.length} medicines/items</td>
                    <td className="py-3 px-3 text-right font-mono text-[#54D68C]">₹{pb.taxTotal.toFixed(2)}</td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-white">₹{pb.grandTotal.toFixed(2)}</td>
                    <td className="py-3 px-3 text-right font-mono text-[#54D68C]">₹{pb.amountPaid.toFixed(2)}</td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-[#FFB871]">₹{pb.balanceDue.toFixed(2)}</td>
                    <td className="py-3 px-3 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white/5 text-white">
                        {pb.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modals */}
      <AddSupplierModal isOpen={isAddSupplierOpen} onClose={() => setIsAddSupplierOpen(false)} />
      {isPurchaseOpen && <PurchaseBillModal isOpen onClose={() => setIsPurchaseOpen(false)} />}
    </div>
  );
}
