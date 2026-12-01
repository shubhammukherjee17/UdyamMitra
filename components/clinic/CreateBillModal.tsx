'use client';

import { workspaceRevision } from '@/lib/workspace/revision';

import { useState, useMemo, useEffect } from 'react';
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
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicBillItem, ClinicPaymentMethod, ClinicBill } from '@/types/clinic';
import { AnimatedNumber, NumberFlowGroup } from '@/components/ui/AnimatedNumber';

interface CreateBillModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBillCreated?: (createdBill: ClinicBill) => void;
}

export function CreateBillModal({ isOpen, onClose, onBillCreated }: CreateBillModalProps) {
  const { patients, doctors, services, inventory, settings, addBill, addPatient } = useClinicStore();

  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [patientSearch, setPatientSearch] = useState('');
  const [isAddingNewPatient, setIsAddingNewPatient] = useState(false);
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientPhone, setNewPatientPhone] = useState('');
  const [newPatientAge, setNewPatientAge] = useState<number | string>(30);
  const [newPatientGender, setNewPatientGender] = useState<'Male' | 'Female' | 'Other'>('Male');

  const [selectedDoctorId, setSelectedDoctorId] = useState<string>(doctors[0]?.id || '');
  const [billDate, setBillDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState<ClinicPaymentMethod>('Cash');
  const [transactionRef, setTransactionRef] = useState('');
  const [notes, setNotes] = useState('');
  const [overallDiscount, setOverallDiscount] = useState<number | string>(0);

  // Line items
  const [items, setItems] = useState<ClinicBillItem[]>([
    {
      id: '1',
      name: 'General Consultation',
      type: 'service',
      quantity: 1,
      unitPrice: 500,
      discount: 0,
      taxRate: 0,
      taxAmount: 0,
      totalAmount: 500
    }
  ]);

  const [amountPaidInput, setAmountPaidInput] = useState<string>('');
  const [isFullPayment, setIsFullPayment] = useState(true);

  // Filtered patients
  const filteredPatients = useMemo(() => {
    if (!patientSearch.trim()) return patients.slice(0, 8);
    const q = patientSearch.toLowerCase();
    return patients.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.phone.includes(q) ||
        p.uhid.toLowerCase().includes(q)
    );
  }, [patients, patientSearch]);

  const selectedPatient = useMemo(() => {
    return patients.find((p) => p.id === selectedPatientId);
  }, [patients, selectedPatientId]);

  const selectedDoctor = useMemo(() => {
    return doctors.find((d) => d.id === selectedDoctorId);
  }, [doctors, selectedDoctorId]);

  // Handle line item updates
  const handleItemChange = (index: number, field: keyof ClinicBillItem, value: unknown) => {
    const updated = [...items];
    const item = { ...updated[index], [field]: value };

    // Recalculate item totals
    const qty = Number(item.quantity) || 1;
    const price = Number(item.unitPrice) || 0;
    const disc = Number(item.discount) || 0;
    const taxRate = Number(item.taxRate) || 0;

    const baseAmount = Math.max(0, qty * price - disc);
    const taxAmt = Number(((baseAmount * taxRate) / 100).toFixed(2));
    const totalAmt = Number((baseAmount + taxAmt).toFixed(2));

    item.taxAmount = taxAmt;
    item.totalAmount = totalAmt;
    updated[index] = item;
    setItems(updated);
  };

  const addItemRow = () => {
    setItems([
      ...items,
      {
        id: String(Date.now()),
        name: '',
        type: 'service',
        quantity: 1,
        unitPrice: 0,
        discount: 0,
        taxRate: 0,
        taxAmount: 0,
        totalAmount: 0
      }
    ]);
  };

  const removeItemRow = (index: number) => {
    if (items.length <= 1) return;
    setItems(items.filter((_, i) => i !== index));
  };

  const handleSelectCatalogItem = (index: number, itemId: string, itemType: 'service' | 'medicine') => {
    if (itemType === 'service') {
      const srv = services.find((s) => s.id === itemId);
      if (!srv) return;
      handleItemChange(index, 'name', srv.name);
      handleItemChange(index, 'type', 'service');
      handleItemChange(index, 'itemId', srv.id);
      handleItemChange(index, 'unitPrice', srv.defaultPrice);
      handleItemChange(index, 'taxRate', srv.taxRate);
    } else {
      const med = inventory.find((m) => m.id === itemId);
      if (!med) return;
      handleItemChange(index, 'name', `${med.name} (${med.unit})`);
      handleItemChange(index, 'type', 'medicine');
      handleItemChange(index, 'itemId', med.id);
      handleItemChange(index, 'unitPrice', med.sellingPrice);
      handleItemChange(index, 'taxRate', med.taxRate);
      handleItemChange(index, 'batchNumber', med.batchNumber);
      handleItemChange(index, 'expiryDate', med.expiryDate);
    }
  };

  // Summary Totals
  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + (Number(item.quantity) || 1) * (Number(item.unitPrice) || 0), 0);
  }, [items]);

  const itemDiscounts = useMemo(() => {
    return items.reduce((sum, item) => sum + (Number(item.discount) || 0), 0);
  }, [items]);

  const totalDiscount = useMemo(() => {
    return itemDiscounts + (Number(overallDiscount) || 0);
  }, [itemDiscounts, overallDiscount]);

  const taxTotal = useMemo(() => {
    return items.reduce((sum, item) => sum + (Number(item.taxAmount) || 0), 0);
  }, [items]);

  const grandTotal = useMemo(() => {
    const raw = subtotal - totalDiscount + taxTotal;
    return Math.max(0, Number(raw.toFixed(2)));
  }, [subtotal, totalDiscount, taxTotal]);

  const amountPaid = useMemo(() => {
    if (isFullPayment) return grandTotal;
    return Math.min(grandTotal, Math.max(0, Number(amountPaidInput) || 0));
  }, [isFullPayment, grandTotal, amountPaidInput]);

  const balanceDue = useMemo(() => {
    return Math.max(0, Number((grandTotal - amountPaid).toFixed(2)));
  }, [grandTotal, amountPaid]);

  const handleSubmit = async (andPrint: boolean = false) => {
    const isCurrent = workspaceRevision.capture();
    let patId = selectedPatientId;
    let patName = selectedPatient?.name || '';
    let patPhone = selectedPatient?.phone || '';
    let patUhid = selectedPatient?.uhid || '';

    // If new patient was typed inline
    if (isAddingNewPatient || !patId) {
      if (!newPatientName.trim() || !newPatientPhone.trim()) {
        alert('Please provide patient name and phone number');
        return;
      }
      const newUhid = `UHID-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
      patId = await addPatient({
        uhid: newUhid,
        name: newPatientName.trim(),
        phone: newPatientPhone.trim(),
        age: Number(newPatientAge) || 0,
        gender: newPatientGender,
        bloodGroup: 'Unknown',
        allergies: [],
        chronicConditions: []
      });
      patName = newPatientName.trim();
      patPhone = newPatientPhone.trim();
      patUhid = newUhid;
    }

    const billNumber = `${settings.billPrefix || 'CLN'}-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    const cgst = Number((taxTotal / 2).toFixed(2));
    const sgst = Number((taxTotal / 2).toFixed(2));

    const sanitizedItems: ClinicBillItem[] = items.map((item) => ({
      ...item,
      quantity: Number(item.quantity) || 1,
      unitPrice: Number(item.unitPrice) || 0,
      discount: Number(item.discount) || 0,
      taxRate: Number(item.taxRate) || 0,
      taxAmount: Number(item.taxAmount) || 0,
      totalAmount: Number(item.totalAmount) || 0
    }));

    const billData: Omit<ClinicBill, 'id'> = {
      billNumber,
      date: new Date(billDate).toISOString(),
      patientId: patId,
      patientName: patName,
      patientPhone: patPhone,
      patientUhid: patUhid,
      doctorId: selectedDoctor?.id,
      doctorName: selectedDoctor?.name || 'Clinic General',
      items: sanitizedItems,
      subtotal,
      discountTotal: totalDiscount,
      taxTotal,
      cgstTotal: cgst,
      sgstTotal: sgst,
      igstTotal: 0,
      grandTotal,
      amountPaid,
      balanceDue,
      paymentMethod,
      paymentStatus: balanceDue === 0 ? 'paid' : amountPaid > 0 ? 'partially_paid' : 'pending',
      transactionRef: transactionRef.trim() || undefined,
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
      createdBy: settings.activeRole
    };

    if (!isCurrent()) return;
    const newDocId = await addBill(billData);
    if (!isCurrent()) return;
    const created = { id: newDocId, ...billData };

    if (onBillCreated) {
      onBillCreated(created);
    }

    onClose();
  };

  // Keyboard shortcut listener within modal
  useEffect(() => {
    if (!isOpen) return;

    const handleModalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'F2' || (e.ctrlKey && e.key === 'Enter') || (e.metaKey && e.key === 'Enter')) {
        e.preventDefault();
        handleSubmit(false);
      }
    };

    window.addEventListener('keydown', handleModalKeyDown);
    return () => window.removeEventListener('keydown', handleModalKeyDown);
  }, [isOpen, handleSubmit, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-[#141613] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-[#1a1c18]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#54D68C]/15 border border-[#54D68C]/30 flex items-center justify-center text-[#54D68C]">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-heading font-bold text-lg text-white">Create Patient Bill & Receipt</h2>
              <p className="text-xs text-[#9A9C97]">Instant reception billing with live GST and stock updates</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-[#9A9C97] hover:text-white hover:bg-white/[0.05] rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 layout-scrollbar">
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
                    value={selectedPatientId}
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
                  {doctors.map((d) => (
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
                  onChange={(e) => {
                    if (e.target.value) {
                      const [type, id] = e.target.value.split(':');
                      addItemRow();
                      setTimeout(() => {
                        handleSelectCatalogItem(items.length, id, type as 'service' | 'medicine');
                      }, 50);
                      e.target.value = '';
                    }
                  }}
                  className="bg-[#1f221c] border border-white/10 text-[11px] text-[#54D68C] rounded-lg px-2.5 py-1 focus:outline-none cursor-pointer"
                >
                  <option value="">+ Add From Catalog...</option>
                  <optgroup label="Clinic Services">
                    {services.map((s) => (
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
                          onChange={(e) => handleItemChange(idx, 'name', e.target.value)}
                          placeholder="Service or medicine name"
                          className="w-full bg-transparent border-b border-transparent hover:border-white/20 focus:border-[#54D68C] px-1 py-1 text-white focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <select
                          value={item.type}
                          onChange={(e) => handleItemChange(idx, 'type', e.target.value)}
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
                          min="1"
                          value={item.quantity}
                          onChange={(e) => handleItemChange(idx, 'quantity', e.target.value === '' ? '' : Number(e.target.value))}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-center text-white focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          value={item.unitPrice}
                          onChange={(e) => handleItemChange(idx, 'unitPrice', e.target.value === '' ? '' : Number(e.target.value))}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-right text-white focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          value={item.discount}
                          onChange={(e) => handleItemChange(idx, 'discount', e.target.value === '' ? '' : Number(e.target.value))}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-right text-white focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <select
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
                        ₹{item.totalAmount.toFixed(2)}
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
        </div>

        {/* Modal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-white/[0.08] bg-[#1a1c18]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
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
              onClick={() => handleSubmit(false)}
              className="px-5 py-2 rounded-full bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs transition-all active:scale-[0.98] shadow-md shadow-[#54D68C]/15 flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Generate Bill & Receipt</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
