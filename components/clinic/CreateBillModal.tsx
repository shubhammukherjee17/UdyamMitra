'use client';

import { workspaceRevision } from '@/lib/workspace/revision';
import { clinicBillInput, clinicBillLine, clinicBillPayment, clinicBillTotals, type ClinicBillInput } from '@/lib/clinic/bill';

import { useState, useMemo, useEffect, useRef } from 'react';
import {
  X,
  Plus,
  Trash2,
  Receipt,
  User,
  Stethoscope,
  IndianRupee,
  Search,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { clinicDate } from '@/lib/clinic/finance';
import { useClinicStore } from '@/store/useClinicStore';
import type { ClinicPaymentMethod, ClinicBill } from '@/types/clinic';
import { AnimatedNumber, NumberFlowGroup } from '@/components/ui/AnimatedNumber';

interface CreateBillModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBillCreated?: (createdBill: ClinicBill) => void;
}

export function CreateBillModal({ isOpen, ...props }: CreateBillModalProps) {
  return isOpen ? <ClinicBillForm {...props} /> : null;
}

type DraftLine = ClinicBillInput['items'][number];

function newLine(): DraftLine {
  return { id: crypto.randomUUID(), name: '', type: 'service', quantity: 1, unitPrice: 0, discount: 0, taxRate: 0 };
}

function previewLine(item: DraftLine) {
  try {
    const { net, tax } = clinicBillLine(item);
    return `₹${((net + tax) / 100).toFixed(2)}`;
  } catch {
    return '—';
  }
}

function ClinicBillForm({ onClose, onBillCreated }: Omit<CreateBillModalProps, 'isOpen'>) {
  const { patients, doctors, services, inventory, addBill } = useClinicStore();
  const activeDoctors = doctors.filter(doctor => doctor.isActive !== false);
  const [patientId, setSelectedPatientId] = useState('');
  const [patientSearch, setPatientSearch] = useState('');
  const [isAddingNewPatient, setIsAddingNewPatient] = useState(false);
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientPhone, setNewPatientPhone] = useState('');
  const [newPatientAge, setNewPatientAge] = useState<number | string>(30);
  const [newPatientGender, setNewPatientGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [selectedDoctorId, setSelectedDoctorId] = useState(activeDoctors[0]?.id ?? '');
  const [billDate, setBillDate] = useState(() => clinicDate(new Date()));
  const [paymentMethod, setPaymentMethod] = useState<ClinicPaymentMethod>('Cash');
  const [transactionRef, setTransactionRef] = useState('');
  const [notes, setNotes] = useState('');
  const [overallDiscount, setOverallDiscount] = useState<number | string>(0);
  const [items, setItems] = useState<DraftLine[]>(() => [
    { ...newLine(), name: 'General Consultation', unitPrice: 500 },
  ]);
  const [amountPaidInput, setAmountPaidInput] = useState('');
  const [isFullPayment, setIsFullPayment] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const requestId = useRef<string | null>(null);

  const filteredPatients = useMemo(() => {
    const query = patientSearch.trim().toLowerCase();
    if (!query) return patients.slice(0, 8);
    return patients.filter(patient => patient.name.toLowerCase().includes(query) ||
      patient.phone?.includes(query) || patient.uhid?.toLowerCase().includes(query));
  }, [patients, patientSearch]);

  function handleItemChange<K extends keyof DraftLine>(index: number, field: K, value: DraftLine[K]) {
    setItems(current => current.map((item, i) => i === index ? { ...item, [field]: value } : item));
  }

  function addItemRow() {
    setItems(current => [...current, newLine()]);
  }

  function removeItemRow(index: number) {
    setItems(current => current.filter((_, i) => i !== index));
  }

  function handleSelectCatalogItem(value: string) {
    const [type, id] = value.split(':');
    const service = services.find(record => type === 'service' && record.id === id);
    const medicine = inventory.find(record => type === 'medicine' && record.id === id);
    if (service) {
      setItems(current => [...current, { ...newLine(), itemId: service.id, name: service.name, unitPrice: service.defaultPrice, taxRate: service.taxRate }]);
    } else if (medicine) {
      setItems(current => [...current, {
        ...newLine(), itemId: medicine.id, name: medicine.name,
        type: medicine.category === 'Consumables' ? 'consumable' : 'medicine',
        unitPrice: medicine.sellingPrice, taxRate: medicine.taxRate,
      }]);
    }
  }

  const preview = useMemo(() => {
    try {
      return clinicBillTotals(items, Number(overallDiscount));
    } catch {
      return null;
    }
  }, [items, overallDiscount]);
  const { subtotal = 0, discountTotal: totalDiscount = 0, taxTotal = 0, grandTotal = 0 } = preview?.amounts ?? {};
  const amountPaid = isFullPayment ? 'full' : Number(amountPaidInput);
  const displayPaid = amountPaid === 'full' ? grandTotal : amountPaid;
  const balanceDue = Math.max(0, Math.round((grandTotal - displayPaid) * 100) / 100);

  const handleSubmit = async () => {
    if (submitting.current) return;
    const isCurrent = workspaceRevision.capture();
    setError('');
    try {
      requestId.current ??= crypto.randomUUID();
      const parsed = clinicBillInput.safeParse({
        requestId: requestId.current, date: billDate,
        patient: isAddingNewPatient ? {
          name: newPatientName, phone: newPatientPhone, age: Number(newPatientAge), gender: newPatientGender,
        } : { id: patientId },
        doctorId: selectedDoctorId || undefined,
        items, overallDiscount: Number(overallDiscount), amountPaid, paymentMethod,
        transactionRef, notes,
      });
      if (!parsed.success) {
        const field = parsed.error.issues[0].path[0];
        throw new Error(field === 'patient' ? 'Choose a patient or enter the new patient’s details.' :
          'Check the bill date, line descriptions, quantities, prices, and payment.');
      }
      if (items.some(line => line.type !== 'service' && !line.itemId)) {
        throw new Error('Add medicines and consumables from the pharmacy catalog so the correct stock is deducted.');
      }
      clinicBillPayment(amountPaid, clinicBillTotals(items, Number(overallDiscount)).totalCents);
      submitting.current = true;
      setIsSaving(true);
      const posted = await addBill(parsed.data);
      if (!posted || !isCurrent()) return;
      onBillCreated?.(posted);
      onClose();
    } catch (cause) {
      if (isCurrent()) setError(cause instanceof Error ? cause.message : 'Could not confirm the bill. Retry this form.');
    } finally {
      submitting.current = false;
      if (isCurrent()) setIsSaving(false);
    }
  };

  useEffect(() => {
    const handleModalKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!submitting.current) onClose();
      } else if (event.key === 'F2' || ((event.ctrlKey || event.metaKey) && event.key === 'Enter')) {
        event.preventDefault();
        void handleSubmit();
      }
    };
    window.addEventListener('keydown', handleModalKeyDown);
    return () => window.removeEventListener('keydown', handleModalKeyDown);
  }, [handleSubmit, onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="clinic-bill-title" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-[#141613] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-[#1a1c18]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#54D68C]/15 border border-[#54D68C]/30 flex items-center justify-center text-[#54D68C]">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h2 id="clinic-bill-title" className="font-heading font-bold text-lg text-white">Create Patient Bill & Receipt</h2>
              <p className="text-xs text-[#9A9C97]">Instant reception billing with live GST and stock updates</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close bill form"
            className="p-2 text-[#9A9C97] hover:text-white hover:bg-white/[0.05] rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        {error && <p role="alert" className="px-6 py-3 bg-red-500/10 text-sm text-red-200">{error}</p>}
        <div className="min-h-0 flex-1 overflow-y-auto layout-scrollbar">
        <fieldset disabled={isSaving} className="min-w-0 p-6 space-y-6">
          {/* Section 1: Patient & Doctor Selection */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
            {/* Patient Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#54D68C] flex items-center gap-1.5 uppercase tracking-wider">
                  <User className="w-3.5 h-3.5" />
                  <span>Patient Selection</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsAddingNewPatient(!isAddingNewPatient)}
                  className="text-[11px] text-[#FFB871] hover:underline font-medium"
                >
                  {isAddingNewPatient ? 'Search Existing Patient' : '+ Quick Add New'}
                </button>
              </div>

              {!isAddingNewPatient ? (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#9A9C97] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Search patient name, phone or UHID..."
                      value={patientSearch}
                      onChange={(e) => setPatientSearch(e.target.value)}
                      className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-[#75777F] focus:outline-none focus:border-[#54D68C]"
                    />
                  </div>
                  <select
                    aria-label="Patient"
                    value={patientId}
                    onChange={(e) => {
                      setSelectedPatientId(e.target.value);
                      setIsAddingNewPatient(false);
                    }}
                    className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#54D68C]"
                  >
                    <option value="">-- Select Patient --</option>
                    {filteredPatients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.phone}) - {p.uhid}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Full Name *"
                    value={newPatientName}
                    onChange={(e) => setNewPatientName(e.target.value)}
                    className="bg-[#1c1f1a] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#54D68C]"
                  />
                  <input
                    type="text"
                    placeholder="Phone No *"
                    value={newPatientPhone}
                    onChange={(e) => setNewPatientPhone(e.target.value)}
                    className="bg-[#1c1f1a] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#54D68C]"
                  />
                  <input
                    type="number"
                    placeholder="Age"
                    value={newPatientAge}
                    onChange={(e) => setNewPatientAge(e.target.value === '' ? '' : Number(e.target.value))}
                    className="bg-[#1c1f1a] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#54D68C]"
                  />
                  <select
                    value={newPatientGender}
                    onChange={(e) => setNewPatientGender(e.target.value as 'Male' | 'Female' | 'Other')}
                    className="bg-[#1c1f1a] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-[#54D68C]"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              )}
            </div>

            {/* Doctor & Date Picker */}
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-[#54D68C] flex items-center gap-1.5 uppercase tracking-wider mb-1">
                  <Stethoscope className="w-3.5 h-3.5" />
                  <span>Attending Doctor</span>
                </label>
                <select
                  value={selectedDoctorId}
                  onChange={(e) => setSelectedDoctorId(e.target.value)}
                  className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#54D68C]"
                >
                  <option value="">Clinic General</option>
                  {activeDoctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.specialization}) - Fee: ₹{d.consultationFee}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-[#9A9C97] block mb-1">Bill Date</label>
                  <input
                    type="date"
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                    className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#54D68C]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#9A9C97] block mb-1">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as ClinicPaymentMethod)}
                    className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#54D68C]"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI / QR Code</option>
                    <option value="Credit Card">Credit Card</option>
                    <option value="Debit Card">Debit Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Bill Line Items Grid */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
                Services & Medicines / Consumables
              </h3>
              <div className="flex items-center gap-2">
                {/* Fast catalog presets */}
                <select
                  aria-label="Add from catalog"
                  value=""
                  onChange={event => handleSelectCatalogItem(event.target.value)}
                  className="bg-[#1f221c] border border-white/10 text-[11px] text-[#54D68C] rounded-lg px-2.5 py-1 focus:outline-none cursor-pointer"
                >
                  <option value="">+ Add From Catalog...</option>
                  <optgroup label="Clinic Services">
                    {services.filter(service => service.isActive !== false).map((s) => (
                      <option key={s.id} value={`service:${s.id}`}>
                        {s.name} (₹{s.defaultPrice})
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Pharmacy Inventory">
                    {inventory.map((m) => (
                      <option key={m.id} value={`medicine:${m.id}`}>
                        {m.name} [Stock: {m.currentStock}] (₹{m.sellingPrice})
                      </option>
                    ))}
                  </optgroup>
                </select>

                <button
                  type="button"
                  onClick={addItemRow}
                  className="flex items-center gap-1 text-xs font-medium text-[#54D68C] hover:bg-[#54D68C]/10 px-2.5 py-1 rounded-lg transition-colors border border-[#54D68C]/30"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Custom Item</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-white/[0.08] rounded-xl bg-[#111310]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                    <th className="py-2.5 px-3 font-semibold">Item / Description</th>
                    <th className="py-2.5 px-2 font-semibold w-24">Type</th>
                    <th className="py-2.5 px-2 font-semibold w-16 text-center">Qty</th>
                    <th className="py-2.5 px-2 font-semibold w-24 text-right">Price (₹)</th>
                    <th className="py-2.5 px-2 font-semibold w-20 text-right">Disc (₹)</th>
                    <th className="py-2.5 px-2 font-semibold w-20 text-center">GST %</th>
                    <th className="py-2.5 px-3 font-semibold w-28 text-right">Total (₹)</th>
                    <th className="py-2.5 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {items.map((item, idx) => (
                    <tr key={item.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="p-2">
                        <input
                          type="text"
                          value={item.name}
                          readOnly={Boolean(item.itemId && item.type !== 'service')}
                          onChange={(e) => handleItemChange(idx, 'name', e.target.value)}
                          placeholder="Service or medicine name"
                          className="w-full bg-transparent border-b border-transparent hover:border-white/20 focus:border-[#54D68C] px-1 py-1 text-white focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <select
                          value={item.type}
                          disabled={Boolean(item.itemId)}
                          onChange={(e) => handleItemChange(idx, 'type', e.target.value as DraftLine['type'])}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-[11px] text-white focus:outline-none"
                        >
                          <option value="service">Service</option>
                          <option value="medicine">Medicine</option>
                          <option value="consumable">Consumable</option>
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          aria-label={`Line ${idx + 1} quantity`}
                          min="0.000001"
                          step="any"
                          value={Number.isFinite(item.quantity) ? item.quantity : ''}
                          onChange={(e) => handleItemChange(idx, 'quantity', e.target.valueAsNumber)}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-center text-white focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          aria-label={`Line ${idx + 1} unit price`}
                          min="0"
                          step="0.01"
                          value={Number.isFinite(item.unitPrice) ? item.unitPrice : ''}
                          onChange={(e) => handleItemChange(idx, 'unitPrice', e.target.valueAsNumber)}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-right text-white focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={Number.isFinite(item.discount) ? item.discount : ''}
                          onChange={(e) => handleItemChange(idx, 'discount', Number(e.target.value))}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-right text-white focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <select
                          aria-label={`Line ${idx + 1} GST rate`}
                          value={item.taxRate}
                          onChange={(e) => handleItemChange(idx, 'taxRate', Number(e.target.value))}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-[11px] text-white focus:outline-none text-center"
                        >
                          <option value="0">0% (Nil)</option>
                          <option value="5">5%</option>
                          <option value="12">12%</option>
                          <option value="18">18%</option>
                        </select>
                      </td>
                      <td className="p-2 text-right font-mono font-semibold text-white">
                        {previewLine(item)}
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeItemRow(idx)}
                          disabled={items.length <= 1}
                          className="p-1 text-[#9A9C97] hover:text-red-400 disabled:opacity-30 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 3: Totals, Payment & Notes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            {/* Notes & Transaction Ref */}
            <div className="space-y-3">
              <div>
                <label className="text-[11px] text-[#9A9C97] block mb-1">Transaction Ref / UPI Ref ID</label>
                <input
                  type="text"
                  placeholder="e.g. UPI-9849204829 or Card Auth 8821"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#54D68C]"
                />
              </div>

              <div>
                <label className="text-[11px] text-[#9A9C97] block mb-1">Doctor/Billing Notes (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="Special instructions, next visit reminders or diagnosis notes..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg p-2 text-xs text-white focus:outline-none focus:border-[#54D68C]"
                />
              </div>
            </div>

            {/* Financial Calculations Box with Animated Rolling Numbers */}
            <NumberFlowGroup>
              <div className="p-4 rounded-xl bg-[#171916] border border-white/10 space-y-2.5">
                <div className="flex justify-between text-xs text-[#9A9C97]">
                  <span>Items Subtotal</span>
                  <span className="font-mono text-white flex items-center">
                    <AnimatedNumber value={subtotal} prefix="₹" format="decimal" />
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-[#9A9C97]">
                  <span>Discounts</span>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-[#9A9C97]">Addl:</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={overallDiscount === 0 ? '' : overallDiscount}
                      onChange={(e) => setOverallDiscount(e.target.value === '' ? '' : Number(e.target.value))}
                      className="w-16 bg-black/40 border border-white/10 rounded px-1.5 py-0.5 text-right font-mono text-xs text-white focus:outline-none"
                    />
                    <span className="font-mono text-[#FFB871] ml-1 flex items-center">
                      -<AnimatedNumber value={totalDiscount} prefix="₹" format="decimal" />
                    </span>
                  </div>
                </div>
                <div className="flex justify-between text-xs text-[#9A9C97]">
                  <span>Applicable GST (CGST+SGST)</span>
                  <span className="font-mono text-white flex items-center">
                    <AnimatedNumber value={taxTotal} prefix="₹" format="decimal" />
                  </span>
                </div>
                <div className="pt-2 border-t border-white/10 flex justify-between items-center text-sm font-bold text-white">
                  <span>Grand Total</span>
                  <span className="font-mono text-base text-[#54D68C] flex items-center">
                    <AnimatedNumber value={grandTotal} prefix="₹" format="decimal" />
                  </span>
                </div>

                {/* Payment Settlement */}
                <div className="pt-3 border-t border-white/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs text-[#9A9C97]">Amount Paid Today</label>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1 text-[11px] text-[#54D68C] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isFullPayment}
                          onChange={(e) => setIsFullPayment(e.target.checked)}
                          className="rounded accent-[#54D68C]"
                        />
                        <span className="flex items-center gap-1">
                          Full (<AnimatedNumber value={grandTotal} prefix="₹" format="decimal" />)
                        </span>
                      </label>
                    </div>
                  </div>

                  {!isFullPayment && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[#9A9C97]">Partial: ₹</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        max={grandTotal}
                        placeholder="0.00"
                        value={amountPaidInput}
                        onChange={(e) => setAmountPaidInput(e.target.value)}
                        className="flex-1 bg-black/50 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white font-mono focus:outline-none focus:border-[#54D68C]"
                      />
                    </div>
                  )}

                  <div className="flex justify-between text-xs pt-1">
                    <span className={balanceDue > 0 ? 'text-[#FFB871] font-semibold' : 'text-[#9A9C97]'}>
                      Balance Outstanding Due
                    </span>
                    <span className={balanceDue > 0 ? 'font-mono font-bold text-[#FFB871] flex items-center' : 'font-mono text-[#54D68C] flex items-center'}>
                      <AnimatedNumber value={balanceDue} prefix="₹" format="decimal" />
                    </span>
                  </div>
                </div>
              </div>
            </NumberFlowGroup>
          </div>
        </fieldset>
        </div>

        {/* Modal Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-white/[0.08] bg-[#1a1c18]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-medium text-[#9A9C97] hover:text-white hover:bg-white/[0.05] rounded-full transition-colors cursor-pointer"
            >
              Cancel <span className="text-[10px] text-[#7D807B] font-mono ml-1">[Esc]</span>
            </button>
            <div className="hidden sm:flex items-center gap-2 text-[11px] text-[#7D807B] font-mono">
              <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[#9A9C97]">F2</span> or <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[#9A9C97]">Ctrl+Enter</span> to save
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSubmit()}
              className="px-5 py-2 rounded-full bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs transition-all active:scale-[0.98] shadow-md shadow-[#54D68C]/15 flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSaving ? 'Posting bill…' : 'Generate Bill & Receipt'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
