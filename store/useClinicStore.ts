/* eslint-disable @typescript-eslint/no-unused-vars */
import { create } from 'zustand';
import { collection, doc, getDocFromServer, getDocsFromServer, limit, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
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

async function directoryDocumentId(path: string, id: string) {
  const saved = await getDocFromServer(doc(db, path, id));
  if (saved.exists()) return id;

  // Earlier versions stored the logical record ID inside an auto-ID document.
  const legacy = await getDocsFromServer(query(collection(db, path), where('id', '==', id), limit(2)));
  if (legacy.size !== 1) throw new Error('Could not identify the saved clinic record. Reload and try again.');
  return legacy.docs[0].id;
}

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
  loadError: string;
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
  loadError: '',
  businessId: null,

  setBusinessId: (id) => {
    set({ ...initialClinicData, businessId: id, isLoading: Boolean(id), loadError: '' });
  },

  fetchClinicData: async () => {
    const isCurrent = workspaceRevision.capture();
    const { businessId } = get();
    if (!businessId) return;

    set({ isLoading: true, loadError: '' });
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
        getCollection<Patient>(`businesses/${businessId}/clinic_patients`),
        getCollection<ClinicDoctor>(`businesses/${businessId}/clinic_doctors`),
        getCollection<ClinicService>(`businesses/${businessId}/clinic_services`),
        getCollection<ClinicInventoryItem>(`businesses/${businessId}/clinic_inventory`).catch(() => []),
        getCollection<ClinicSupplier>(`businesses/${businessId}/clinic_suppliers`).catch(() => []),
        getCollection<ClinicExpense>(`businesses/${businessId}/clinic_expenses`).catch(() => []),
        getCollection<ClinicPurchaseBill>(`businesses/${businessId}/clinic_purchases`).catch(() => []),
        getCollection<ClinicPaymentRecord>(`businesses/${businessId}/clinic_payments`).catch(() => []),
        getCollection<ClinicStockAdjustment>(`businesses/${businessId}/clinic_stock_adjustments`).catch(() => []),
        getCollection<ClinicAuditLog>(`businesses/${businessId}/clinic_audits`).catch(() => []),
        getDocument<ClinicSettings>(`businesses/${businessId}/clinic_settings`, 'general')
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
      set({ isLoading: false, loadError: 'Could not load clinic directories. Check your connection and access, then try again.' });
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
    const { settings, logAudit, businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const docId = `pat-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const newPatient: Patient = {
      totalSpent: 0,
      outstandingBalance: 0,
      ...patientData,
      id: docId,
      createdAt: now,
      updatedAt: now
    };

    await setDocument(`businesses/${businessId}/clinic_patients`, docId, newPatient);
    if (!isCurrent()) return docId;
    set(state => ({ patients: [newPatient, ...state.patients] }));

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'added_patient',
      resource: 'Patients',
      details: `Registered new patient: ${patientData.name} (${patientData.uhid})`
    });

    return docId;
  },

  updatePatient: async (id, updates) => {
    const { businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const path = `businesses/${businessId}/clinic_patients`;
    const changes = { ...updates, updatedAt: new Date().toISOString() };
    await updateDocument(path, await directoryDocumentId(path, id), changes);
    if (isCurrent()) set(state => ({ patients: state.patients.map(record => record.id === id ? { ...record, ...changes } : record) }));
  },

  addDoctor: async (docData) => {
    const { settings, logAudit, businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const docId = `doc-${crypto.randomUUID()}`;
    const newDoc: ClinicDoctor = {
      totalConsultations: 0,
      totalRevenueGenerated: 0,
      ...docData,
      id: docId,
      createdAt: new Date().toISOString()
    };

    await setDocument(`businesses/${businessId}/clinic_doctors`, docId, newDoc);
    if (!isCurrent()) return docId;
    set(state => ({ doctors: [...state.doctors, newDoc] }));

    logAudit({
      actorName: settings.activeRole,
      actorRole: settings.activeRole,
      action: 'updated_doctor',
      resource: 'Doctors',
      details: `Added new doctor: ${docData.name} (${docData.specialization})`
    });

    return docId;
  },

  updateDoctor: async (id, updates) => {
    const { businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const path = `businesses/${businessId}/clinic_doctors`;
    await updateDocument(path, await directoryDocumentId(path, id), updates);
    if (isCurrent()) set(state => ({ doctors: state.doctors.map(record => record.id === id ? { ...record, ...updates } : record) }));
  },

  deleteDoctor: async (id) => {
    const { businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const path = `businesses/${businessId}/clinic_doctors`;
    await deleteDocument(path, await directoryDocumentId(path, id));
    if (isCurrent()) set(state => ({ doctors: state.doctors.filter(record => record.id !== id) }));
  },

  addService: async (srvData) => {
    const { businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const srvId = `srv-${crypto.randomUUID()}`;
    const newService: ClinicService = { id: srvId, ...srvData };
    await setDocument(`businesses/${businessId}/clinic_services`, srvId, newService);
    if (!isCurrent()) return srvId;
    set(state => ({ services: [...state.services, newService] }));

    return srvId;
  },

  updateService: async (id, updates) => {
    const { businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const path = `businesses/${businessId}/clinic_services`;
    await updateDocument(path, await directoryDocumentId(path, id), updates);
    if (isCurrent()) set(state => ({ services: state.services.map(record => record.id === id ? { ...record, ...updates } : record) }));
  },

  deleteService: async (id) => {
    const { businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const path = `businesses/${businessId}/clinic_services`;
    await deleteDocument(path, await directoryDocumentId(path, id));
    if (isCurrent()) set(state => ({ services: state.services.filter(record => record.id !== id) }));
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
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    await setDocument(`businesses/${businessId}/clinic_settings`, 'general', updates);
    if (!isCurrent()) return;
    set(state => ({ settings: { ...state.settings, ...updates } }));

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
