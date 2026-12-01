/* eslint-disable @typescript-eslint/no-unused-vars */
import { create } from 'zustand';
import {
  Patient,
  ClinicDoctor,
  ClinicService,
  ClinicBill,
  ClinicPaymentRecord,
  ClinicInventoryItem,
  ClinicStockAdjustment,
  ClinicSupplier,
  ClinicPurchaseBill,
  ClinicExpense,
  ClinicAuditLog,
  ClinicSettings,
  ClinicRole,
  ClinicPaymentMethod
} from '@/types/clinic';
import { getCollection, getDocument, setDocument, addDocument, updateDocument, deleteDocument } from '@/lib/firebase/firestore';
import { workspaceRevision } from '@/lib/workspace/revision';

// Default Blank Clinic Settings
const defaultSettings: ClinicSettings = {
  clinicName: '',
  doctorInCharge: '',
  tagline: '',
  regNumber: '',
  address: '',
  phone: '',
  email: '',
  gstin: '',
  billPrefix: 'CLN',
  defaultTaxRate: 0,
  upiId: '',
  termsAndConditions: '1. Please retain this bill for all insurance and tax purposes.\n2. Consultations valid for 7 days for review without extra fees.\n3. Pharmacy goods once sold cannot be returned without original batch seal.',
  activeRole: 'Owner/Admin'
};

interface ClinicState {
  doctors: ClinicDoctor[];
  services: ClinicService[];
  inventory: ClinicInventoryItem[];
  patients: Patient[];
  suppliers: ClinicSupplier[];
  bills: ClinicBill[];
  payments: ClinicPaymentRecord[];
  expenses: ClinicExpense[];
  purchaseBills: ClinicPurchaseBill[];
  stockAdjustments: ClinicStockAdjustment[];
  auditLogs: ClinicAuditLog[];
  settings: ClinicSettings;
  isLoading: boolean;
  businessId: string | null;

  // Actions
  setBusinessId: (id: string | null) => void;
  fetchClinicData: () => Promise<void>;

  // Billing Actions
  addBill: (bill: Omit<ClinicBill, 'id'>) => Promise<string>;
  updateBill: (id: string, updates: Partial<ClinicBill>) => Promise<void>;
  collectPayment: (payment: Omit<ClinicPaymentRecord, 'id'>) => Promise<string>;
  issueRefund: (billId: string, refundAmount: number, reason: string) => Promise<void>;
  cancelBill: (billId: string, reason: string) => Promise<void>;

  // Patient Actions
  addPatient: (patient: Omit<Patient, 'id' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updatePatient: (id: string, updates: Partial<Patient>) => Promise<void>;

  // Doctor Actions
  addDoctor: (doctor: Omit<ClinicDoctor, 'id' | 'createdAt'>) => Promise<string>;
  updateDoctor: (id: string, updates: Partial<ClinicDoctor>) => Promise<void>;
  deleteDoctor: (id: string) => Promise<void>;

  // Service Actions
  addService: (service: Omit<ClinicService, 'id'>) => Promise<string>;
  updateService: (id: string, updates: Partial<ClinicService>) => Promise<void>;
  deleteService: (id: string) => Promise<void>;

  // Inventory Actions
  addInventoryItem: (item: Omit<ClinicInventoryItem, 'id' | 'createdAt'>) => Promise<string>;
  updateInventoryItem: (id: string, updates: Partial<ClinicInventoryItem>) => Promise<void>;
  adjustStock: (adjustment: Omit<ClinicStockAdjustment, 'id' | 'date' | 'recordedBy'>) => Promise<void>;

  // Supplier & Purchase Actions
  addSupplier: (supplier: Omit<ClinicSupplier, 'id' | 'createdAt'>) => Promise<string>;
  updateSupplier: (id: string, updates: Partial<ClinicSupplier>) => Promise<void>;
  addPurchaseBill: (bill: Omit<ClinicPurchaseBill, 'id'>) => Promise<string>;

  // Expense Actions
  addExpense: (expense: Omit<ClinicExpense, 'id' | 'createdAt'>) => Promise<string>;
  deleteExpense: (id: string) => Promise<void>;

  // Settings & Role Actions
  updateSettings: (updates: Partial<ClinicSettings>) => Promise<void>;
  setActiveRole: (role: ClinicRole) => void;
  logAudit: (log: Omit<ClinicAuditLog, 'id' | 'timestamp'>) => void;
}

const initialClinicData = {
  doctors: [],
  services: [],
  inventory: [],
  patients: [],
  suppliers: [],
  bills: [],
  payments: [],
  expenses: [],
  purchaseBills: [],
  stockAdjustments: [],
  auditLogs: [],
  settings: defaultSettings,
};

export const useClinicStore = create<ClinicState>((set, get) => ({
  ...initialClinicData,
  isLoading: false,
  businessId: null,

  setBusinessId: (id) => {
    set({ ...initialClinicData, businessId: id, isLoading: Boolean(id) });
  },

  fetchClinicData: async () => {
    const isCurrent = workspaceRevision.capture();
    const { businessId } = get();
    if (!businessId) return;

    set({ isLoading: true });
    try {
      const [
        billsData,
        patientsData,
        doctorsData,
        servicesData,
        inventoryData,
        suppliersData,
        expensesData,
        purchasesData,
        paymentsData,
        stockAdjustmentsData,
        auditData,
        settingsData
      ] = await Promise.all([
        getCollection<ClinicBill>(`businesses/${businessId}/clinic_bills`).catch(() => []),
        getCollection<Patient>(`businesses/${businessId}/clinic_patients`).catch(() => []),
        getCollection<ClinicDoctor>(`businesses/${businessId}/clinic_doctors`).catch(() => []),
        getCollection<ClinicService>(`businesses/${businessId}/clinic_services`).catch(() => []),
        getCollection<ClinicInventoryItem>(`businesses/${businessId}/clinic_inventory`).catch(() => []),
        getCollection<ClinicSupplier>(`businesses/${businessId}/clinic_suppliers`).catch(() => []),
        getCollection<ClinicExpense>(`businesses/${businessId}/clinic_expenses`).catch(() => []),
        getCollection<ClinicPurchaseBill>(`businesses/${businessId}/clinic_purchases`).catch(() => []),
        getCollection<ClinicPaymentRecord>(`businesses/${businessId}/clinic_payments`).catch(() => []),
        getCollection<ClinicStockAdjustment>(`businesses/${businessId}/clinic_stock_adjustments`).catch(() => []),
        getCollection<ClinicAuditLog>(`businesses/${businessId}/clinic_audits`).catch(() => []),
        getDocument<ClinicSettings>(`businesses/${businessId}/clinic_settings`, 'general').catch(() => null)
      ]);
      if (!isCurrent()) return;

      set({
        bills: billsData,
        patients: patientsData,
        doctors: doctorsData,
        services: servicesData,
        inventory: inventoryData,
        suppliers: suppliersData,
        expenses: expensesData,
        purchaseBills: purchasesData,
        payments: paymentsData,
        stockAdjustments: stockAdjustmentsData,
        auditLogs: auditData,
        settings: settingsData ? { ...defaultSettings, ...settingsData } : defaultSettings,
        isLoading: false
      });
    } catch (err) {
      if (!isCurrent()) return;
      console.error('Error fetching clinic data:', err);
      set({ isLoading: false });
    }
  },

  logAudit: (logData) => {
    const newLog: ClinicAuditLog = {
      id: `aud-${Date.now()}`,
      timestamp: new Date().toISOString(),
      ...logData
    };
    set((state) => ({
      auditLogs: [newLog, ...state.auditLogs]
    }));

    const { businessId } = get();
    if (businessId) {
      addDocument(`businesses/${businessId}/clinic_audits`, newLog).catch(console.error);
    }
  },

  addBill: async (billData) => {
    const { businessId, bills, inventory, patients, settings, logAudit } = get();
    const docId = `bill-${Date.now()}`;
    const newBill: ClinicBill = { id: docId, ...billData };

    // 1. Auto-deduct stock for sold medicines & consumables
    const updatedInventory = [...inventory];
    for (const item of billData.items) {
      if (item.type === 'medicine' || item.type === 'consumable') {
        const invIndex = updatedInventory.findIndex(
          (inv) => (item.itemId && inv.id === item.itemId) || inv.name.toLowerCase() === item.name.toLowerCase()
        );
        if (invIndex >= 0) {
          const prevStock = updatedInventory[invIndex].currentStock;
          updatedInventory[invIndex] = {
            ...updatedInventory[invIndex],
            currentStock: Math.max(0, prevStock - item.quantity)
          };
        }
      }
    }

    // 2. Update patient lifetime spend & outstanding balance
    const updatedPatients = patients.map((pat) => {
      if (pat.id === billData.patientId || pat.name.toLowerCase() === billData.patientName.toLowerCase()) {
        return {
          ...pat,
          totalSpent: (pat.totalSpent || 0) + billData.grandTotal,
          outstandingBalance: (pat.outstandingBalance || 0) + billData.balanceDue,
          lastVisitDate: billData.date
        };
      }
      return pat;
    });

    // 3. If initial payment was made, add payment record
    const updatedPayments = [...get().payments];
    if (billData.amountPaid > 0) {
      const payId = `pay-${Date.now()}`;
      const payRecord: ClinicPaymentRecord = {
        id: payId,
        billId: docId,
        billNumber: billData.billNumber,
        patientId: billData.patientId,
        patientName: billData.patientName,
        amount: billData.amountPaid,
        paymentMethod: billData.paymentMethod,
        transactionRef: billData.transactionRef,
        paymentDate: billData.date,
        recordedBy: settings.activeRole,
        notes: 'Initial billing payment'
      };
      updatedPayments.unshift(payRecord);
    }

    set({
      bills: [newBill, ...bills],
      inventory: updatedInventory,
      patients: updatedPatients,
      payments: updatedPayments
    });

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'created_bill',
      resource: 'Billing',
      details: `Generated Bill #${billData.billNumber} for ${billData.patientName} (₹${billData.grandTotal.toFixed(2)})`
    });

    if (businessId) {
      addDocument(`businesses/${businessId}/clinic_bills`, newBill).catch(console.error);
    }

    return docId;
  },

  updateBill: async (id, updates) => {
    const { businessId, bills, settings, logAudit } = get();
    const updatedBills = bills.map((b) => (b.id === id ? { ...b, ...updates } : b));
    set({ bills: updatedBills });

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'updated_bill',
      resource: 'Billing',
      details: `Updated Bill #${id}`
    });

    if (businessId) {
      updateDocument(`businesses/${businessId}/clinic_bills`, id, updates).catch(console.error);
    }
  },

  collectPayment: async (paymentData) => {
    const { businessId, payments, bills, patients, settings, logAudit } = get();
    const payId = `pay-${Date.now()}`;
    const newPayment: ClinicPaymentRecord = { id: payId, ...paymentData };

    // 1. Update bill amounts
    const targetBill = bills.find((b) => b.id === paymentData.billId || b.billNumber === paymentData.billNumber);
    let updatedBills = [...bills];
    if (targetBill) {
      const newAmountPaid = targetBill.amountPaid + paymentData.amount;
      const newBalanceDue = Math.max(0, targetBill.grandTotal - newAmountPaid);
      const newStatus = newBalanceDue <= 0 ? 'paid' : 'partially_paid';

      updatedBills = bills.map((b) =>
        b.id === targetBill.id
          ? {
              ...b,
              amountPaid: newAmountPaid,
              balanceDue: newBalanceDue,
              paymentStatus: newStatus
            }
          : b
      );
    }

    // 2. Reduce patient outstanding balance
    const updatedPatients = patients.map((p) => {
      if (p.id === paymentData.patientId || p.name.toLowerCase() === paymentData.patientName.toLowerCase()) {
        return {
          ...p,
          outstandingBalance: Math.max(0, (p.outstandingBalance || 0) - paymentData.amount)
        };
      }
      return p;
    });

    set({
      payments: [newPayment, ...payments],
      bills: updatedBills,
      patients: updatedPatients
    });

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'collected_payment',
      resource: 'Payment',
      details: `Collected ₹${paymentData.amount.toFixed(2)} for Bill #${paymentData.billNumber} from ${paymentData.patientName} via ${paymentData.paymentMethod}`
    });

    if (businessId) {
      addDocument(`businesses/${businessId}/clinic_payments`, newPayment).catch(console.error);
    }

    return payId;
  },

  issueRefund: async (billId, refundAmount, reason) => {
    const { bills, settings, logAudit, businessId } = get();
    const bill = bills.find((b) => b.id === billId);
    if (!bill) return;

    const updatedBills = bills.map((b) =>
      b.id === billId
        ? {
            ...b,
            refundAmount,
            refundReason: reason,
            refundDate: new Date().toISOString(),
            paymentStatus: (refundAmount >= b.amountPaid ? 'refunded' : b.paymentStatus) as ClinicBill['paymentStatus']
          }
        : b
    );

    set({ bills: updatedBills });

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'issued_refund',
      resource: 'Billing',
      details: `Issued refund of ₹${refundAmount.toFixed(2)} on Bill #${bill.billNumber}. Reason: ${reason}`
    });

    if (businessId) {
      updateDocument(`businesses/${businessId}/clinic_bills`, billId, {
        refundAmount,
        refundReason: reason,
        refundDate: new Date().toISOString()
      }).catch(console.error);
    }
  },

  cancelBill: async (billId, reason) => {
    const { bills, settings, logAudit, businessId } = get();
    const bill = bills.find((b) => b.id === billId);
    if (!bill) return;

    const updatedBills = bills.map((b) =>
      b.id === billId
        ? {
            ...b,
            paymentStatus: 'cancelled' as ClinicBill['paymentStatus'],
            cancelledAt: new Date().toISOString(),
            cancelledReason: reason
          }
        : b
    );

    set({ bills: updatedBills });

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'cancelled_bill',
      resource: 'Billing',
      details: `Cancelled Bill #${bill.billNumber}. Reason: ${reason}`
    });

    if (businessId) {
      updateDocument(`businesses/${businessId}/clinic_bills`, billId, {
        paymentStatus: 'cancelled',
        cancelledAt: new Date().toISOString(),
        cancelledReason: reason
      }).catch(console.error);
    }
  },

  addPatient: async (patientData) => {
    const { patients, settings, logAudit, businessId } = get();
    const docId = `pat-${Date.now()}`;
    const now = new Date().toISOString();
    const newPatient: Patient = {
      totalSpent: 0,
      outstandingBalance: 0,
      ...patientData,
      id: docId,
      createdAt: now,
      updatedAt: now
    };

    set({ patients: [newPatient, ...patients] });

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'added_patient',
      resource: 'Patients',
      details: `Registered new patient: ${patientData.name} (${patientData.uhid})`
    });

    if (businessId) {
      addDocument(`businesses/${businessId}/clinic_patients`, newPatient).catch(console.error);
    }

    return docId;
  },

  updatePatient: async (id, updates) => {
    const { patients, businessId } = get();
    const updated = patients.map((p) => (p.id === id ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p));
    set({ patients: updated });

    if (businessId) {
      updateDocument(`businesses/${businessId}/clinic_patients`, id, updates).catch(console.error);
    }
  },

  addDoctor: async (docData) => {
    const { doctors, settings, logAudit, businessId } = get();
    const docId = `doc-${Date.now()}`;
    const newDoc: ClinicDoctor = {
      totalConsultations: 0,
      totalRevenueGenerated: 0,
      ...docData,
      id: docId,
      createdAt: new Date().toISOString()
    };

    set({ doctors: [...doctors, newDoc] });

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'updated_doctor',
      resource: 'Doctors',
      details: `Added new doctor: ${docData.name} (${docData.specialization})`
    });

    if (businessId) {
      addDocument(`businesses/${businessId}/clinic_doctors`, newDoc).catch(console.error);
    }

    return docId;
  },

  updateDoctor: async (id, updates) => {
    const { doctors, businessId } = get();
    const updated = doctors.map((d) => (d.id === id ? { ...d, ...updates } : d));
    set({ doctors: updated });

    if (businessId) {
      updateDocument(`businesses/${businessId}/clinic_doctors`, id, updates).catch(console.error);
    }
  },

  deleteDoctor: async (id) => {
    const { doctors, businessId } = get();
    set({ doctors: doctors.filter((d) => d.id !== id) });

    if (businessId) {
      deleteDocument(`businesses/${businessId}/clinic_doctors`, id).catch(console.error);
    }
  },

  addService: async (srvData) => {
    const { services, businessId } = get();
    const srvId = `srv-${Date.now()}`;
    const newService: ClinicService = { id: srvId, ...srvData };
    set({ services: [...services, newService] });

    if (businessId) {
      addDocument(`businesses/${businessId}/clinic_services`, newService).catch(console.error);
    }

    return srvId;
  },

  updateService: async (id, updates) => {
    const { services, businessId } = get();
    set({ services: services.map((s) => (s.id === id ? { ...s, ...updates } : s)) });

    if (businessId) {
      updateDocument(`businesses/${businessId}/clinic_services`, id, updates).catch(console.error);
    }
  },

  deleteService: async (id) => {
    const { services, businessId } = get();
    set({ services: services.filter((s) => s.id !== id) });

    if (businessId) {
      deleteDocument(`businesses/${businessId}/clinic_services`, id).catch(console.error);
    }
  },

  addInventoryItem: async (itemData) => {
    const { inventory, businessId } = get();
    const itemId = `med-${Date.now()}`;
    const newItem: ClinicInventoryItem = {
      ...itemData,
      id: itemId,
      createdAt: new Date().toISOString()
    };
    set({ inventory: [...inventory, newItem] });

    if (businessId) {
      addDocument(`businesses/${businessId}/clinic_inventory`, newItem).catch(console.error);
    }

    return itemId;
  },

  updateInventoryItem: async (id, updates) => {
    const { inventory, businessId } = get();
    set({ inventory: inventory.map((i) => (i.id === id ? { ...i, ...updates } : i)) });

    if (businessId) {
      updateDocument(`businesses/${businessId}/clinic_inventory`, id, updates).catch(console.error);
    }
  },

  adjustStock: async (adjData) => {
    const { inventory, stockAdjustments, settings, logAudit, businessId } = get();
    const adjId = `adj-${Date.now()}`;
    const record: ClinicStockAdjustment = {
      ...adjData,
      id: adjId,
      date: new Date().toISOString(),
      recordedBy: settings.activeRole
    };

    const updatedInv = inventory.map((item) => {
      if (item.id === adjData.itemId) {
        const newStock =
          adjData.type === 'add'
            ? item.currentStock + adjData.quantity
            : Math.max(0, item.currentStock - adjData.quantity);
        return { ...item, currentStock: newStock };
      }
      return item;
    });

    set({
      inventory: updatedInv,
      stockAdjustments: [record, ...stockAdjustments]
    });

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'adjusted_stock',
      resource: 'Inventory',
      details: `${adjData.type === 'add' ? 'Added' : 'Reduced'} ${adjData.quantity} of ${adjData.itemName}. Reason: ${adjData.reason}`
    });

    if (businessId) {
      addDocument(`businesses/${businessId}/clinic_stock_adjustments`, record).catch(console.error);
    }
  },

  addSupplier: async (supData) => {
    const { suppliers, businessId } = get();
    const supId = `sup-${Date.now()}`;
    const newSup: ClinicSupplier = {
      totalPurchases: 0,
      ...supData,
      id: supId,
      createdAt: new Date().toISOString()
    };
    set({ suppliers: [...suppliers, newSup] });

    if (businessId) {
      addDocument(`businesses/${businessId}/clinic_suppliers`, newSup).catch(console.error);
    }

    return supId;
  },

  updateSupplier: async (id, updates) => {
    const { suppliers, businessId } = get();
    set({ suppliers: suppliers.map((s) => (s.id === id ? { ...s, ...updates } : s)) });

    if (businessId) {
      updateDocument(`businesses/${businessId}/clinic_suppliers`, id, updates).catch(console.error);
    }
  },

  addPurchaseBill: async (billData) => {
    const { purchaseBills, suppliers, inventory, settings, logAudit, businessId } = get();
    const pbId = `pb-${Date.now()}`;
    const newPB: ClinicPurchaseBill = { id: pbId, ...billData };

    // 1. Increment inventory stocks
    const updatedInventory = [...inventory];
    for (const pItem of billData.items) {
      const matchIdx = updatedInventory.findIndex(
        (i) => (pItem.itemId && i.id === pItem.itemId) || i.name.toLowerCase() === pItem.itemName.toLowerCase()
      );
      if (matchIdx >= 0) {
        updatedInventory[matchIdx] = {
          ...updatedInventory[matchIdx],
          currentStock: updatedInventory[matchIdx].currentStock + pItem.quantity,
          batchNumber: pItem.batchNumber || updatedInventory[matchIdx].batchNumber,
          expiryDate: pItem.expiryDate || updatedInventory[matchIdx].expiryDate,
          purchasePrice: pItem.unitPrice || updatedInventory[matchIdx].purchasePrice
        };
      } else {
        // Create new item in inventory
        updatedInventory.push({
          id: `med-${Date.now()}-${Math.random().toString(36).substring(7)}`,
          name: pItem.itemName,
          sku: `SKU-${pItem.itemName.substring(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`,
          category: pItem.category,
          batchNumber: pItem.batchNumber,
          expiryDate: pItem.expiryDate,
          purchasePrice: pItem.unitPrice,
          sellingPrice: Math.round(pItem.unitPrice * 1.4),
          currentStock: pItem.quantity,
          reorderLevel: 20,
          supplierName: billData.supplierName,
          taxRate: pItem.taxRate,
          unit: pItem.unit || 'Strip',
          createdAt: new Date().toISOString()
        });
      }
    }

    // 2. Update supplier outstanding balance & purchase total
    const updatedSuppliers = suppliers.map((s) => {
      if (s.id === billData.supplierId || s.name.toLowerCase() === billData.supplierName.toLowerCase()) {
        return {
          ...s,
          outstandingBalance: s.outstandingBalance + billData.balanceDue,
          totalPurchases: (s.totalPurchases || 0) + billData.grandTotal
        };
      }
      return s;
    });

    set({
      purchaseBills: [newPB, ...purchaseBills],
      inventory: updatedInventory,
      suppliers: updatedSuppliers
    });

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'recorded_purchase',
      resource: 'Purchases',
      details: `Recorded purchase bill #${billData.invoiceNumber} from ${billData.supplierName} (₹${billData.grandTotal.toFixed(2)})`
    });

    if (businessId) {
      addDocument(`businesses/${businessId}/clinic_purchases`, newPB).catch(console.error);
    }

    return pbId;
  },

  addExpense: async (expData) => {
    const { expenses, settings, logAudit, businessId } = get();
    const expId = `exp-${Date.now()}`;
    const newExp: ClinicExpense = {
      ...expData,
      id: expId,
      createdAt: new Date().toISOString()
    };
    set({ expenses: [newExp, ...expenses] });

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'recorded_expense',
      resource: 'Expenses',
      details: `Recorded expense ₹${expData.amount.toFixed(2)} under ${expData.category} (Paid to: ${expData.paidTo})`
    });

    if (businessId) {
      addDocument(`businesses/${businessId}/clinic_expenses`, newExp).catch(console.error);
    }

    return expId;
  },

  deleteExpense: async (id) => {
    const { expenses, businessId } = get();
    set({ expenses: expenses.filter((e) => e.id !== id) });

    if (businessId) {
      deleteDocument(`businesses/${businessId}/clinic_expenses`, id).catch(console.error);
    }
  },

  updateSettings: async (updates) => {
    const { settings, businessId, logAudit } = get();
    const newSettings = { ...settings, ...updates };
    set({ settings: newSettings });

    if (businessId) {
      setDocument(`businesses/${businessId}/clinic_settings`, 'general', newSettings).catch(console.error);
    }

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'updated_settings',
      resource: 'Settings',
      details: 'Updated clinic configuration and profile settings'
    });
  },

  setActiveRole: (role) => {
    set((state) => ({
      settings: { ...state.settings, activeRole: role }
    }));
  }
}));
