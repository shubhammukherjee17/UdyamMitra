/* eslint-disable @typescript-eslint/no-unused-vars */
import { create } from 'zustand';
import { collection, doc, getDocFromServer, getDocsFromServer, limit, query, where } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/config';
import type { ClinicOperationInput, ClinicOperationResult } from '@/lib/clinic/operations';
import type { ClinicBillInput, ClinicBillResult } from '@/lib/clinic/bill';
import { reconcileClinicBills, type ClinicSettlementInput, type ClinicSettlementResult } from '@/lib/clinic/settlement';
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

function upsertRecords<T extends { id: string }>(records: T[], saved: T[]) {
  const ids = new Set(saved.map(record => record.id));
  return [...saved, ...records.filter(record => !ids.has(record.id))];
}

async function submitClinicTransaction<T extends { bill: ClinicBill } | ClinicOperationResult>(
  endpoint: 'bill' | 'settlement' | 'operations', businessId: string | null, input: ClinicBillInput | ClinicSettlementInput | ClinicOperationInput,
  isCurrent: () => boolean,
) {
  const user = auth.currentUser;
  if (!businessId || !user) throw new Error('Open an authorized clinic workspace first.');
  const message = 'Could not confirm the save. Retry this form with the same details.';
  let response;
  try {
    const token = await user.getIdToken();
    if (!isCurrent()) return null;
    response = await fetch(`/api/clinic/${endpoint}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, businessId }),
    });
  } catch {
    throw new Error(message);
  }
  const result = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!isCurrent() || auth.currentUser !== user) return null;
  if (!response.ok || !result || typeof result !== 'object' ||
    !(endpoint === 'operations' ? 'audit' in result : 'bill' in result)) {
    throw new Error(result?.error || message);
  }
  return result;
}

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
  addBill: (input: ClinicBillInput) => Promise<ClinicBill | null>;
  settleBill: (input: ClinicSettlementInput) => Promise<boolean>;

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
  recordOperation: (input: ClinicOperationInput) => Promise<boolean>;

  // Supplier & Purchase Actions
  addSupplier: (supplier: Omit<ClinicSupplier, 'id' | 'createdAt'>) => Promise<string>;
  updateSupplier: (id: string, updates: Partial<ClinicSupplier>) => Promise<void>;

  // Expense Actions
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
        bills: reconcileClinicBills(billsData, paymentsData),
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

  addBill: async (input) => {
    const { businessId } = get();
    const isCurrent = workspaceRevision.capture();
    const result = await submitClinicTransaction<ClinicBillResult>('bill', businessId, input, isCurrent);
    if (!result) return null;
    const balances = new Map(result.inventory.map(item => [item.id, item.currentStock]));
    set(state => ({
      bills: upsertRecords(state.bills, [result.bill]),
      patients: result.patient ? upsertRecords(state.patients, [result.patient]) : state.patients,
      inventory: state.inventory.map(item => balances.has(item.id) ? { ...item, currentStock: balances.get(item.id)! } : item),
      payments: result.payment ? upsertRecords(state.payments, [result.payment]) : state.payments,
      stockAdjustments: upsertRecords(state.stockAdjustments, result.movements),
      auditLogs: result.audit ? upsertRecords(state.auditLogs, [result.audit]) : state.auditLogs,
    }));
    return result.bill;
  },

  settleBill: async (input) => {
    const { businessId } = get();
    const isCurrent = workspaceRevision.capture();
    const result = await submitClinicTransaction<ClinicSettlementResult>('settlement', businessId, input, isCurrent);
    if (!result) return false;
    set(state => ({
      bills: upsertRecords(state.bills, [result.bill]),
      patients: upsertRecords(state.patients, [result.patient]),
      payments: result.payment ? upsertRecords(state.payments, [result.payment]) : state.payments,
      auditLogs: upsertRecords(state.auditLogs, [result.audit]),
    }));
    return true;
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

  addInventoryItem: async (data) => {
    const { businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const id = `med-${crypto.randomUUID()}`;
    const record: ClinicInventoryItem = { ...data, id, createdAt: new Date().toISOString() };
    await setDocument(`businesses/${businessId}/clinic_inventory`, id,
      Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined)));
    if (isCurrent()) set(state => ({ inventory: upsertRecords(state.inventory, [record]) }));
    return id;
  },

  updateInventoryItem: async (id, updates) => {
    const { businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const path = `businesses/${businessId}/clinic_inventory`;
    await updateDocument(path, await directoryDocumentId(path, id), updates);
    if (isCurrent()) set(state => ({ inventory: state.inventory.map(record => record.id === id ? { ...record, ...updates } : record) }));
  },

  addSupplier: async (data) => {
    const { businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const id = `sup-${crypto.randomUUID()}`;
    const record: ClinicSupplier = { ...data, totalPurchases: 0, id, createdAt: new Date().toISOString() };
    await setDocument(`businesses/${businessId}/clinic_suppliers`, id,
      Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined)));
    if (isCurrent()) set(state => ({ suppliers: upsertRecords(state.suppliers, [record]) }));
    return id;
  },

  updateSupplier: async (id, updates) => {
    const { businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const path = `businesses/${businessId}/clinic_suppliers`;
    await updateDocument(path, await directoryDocumentId(path, id), updates);
    if (isCurrent()) set(state => ({ suppliers: state.suppliers.map(record => record.id === id ? { ...record, ...updates } : record) }));
  },

  recordOperation: async (input) => {
    const { businessId } = get();
    const isCurrent = workspaceRevision.capture();
    const result = await submitClinicTransaction<ClinicOperationResult>('operations', businessId, input, isCurrent);
    if (!result) return false;
    set(state => ({
      inventory: upsertRecords(state.inventory, result.inventory),
      stockAdjustments: upsertRecords(state.stockAdjustments, result.movements),
      suppliers: result.supplier ? upsertRecords(state.suppliers, [result.supplier]) : state.suppliers,
      purchaseBills: result.purchase ? upsertRecords(state.purchaseBills, [result.purchase]) : state.purchaseBills,
      expenses: result.expense ? upsertRecords(state.expenses, [result.expense]) : state.expenses,
      auditLogs: upsertRecords(state.auditLogs, [result.audit]),
    }));
    return true;
  },

  deleteExpense: async (id) => {
    const { businessId } = get();
    if (!businessId) throw new Error('Open an authorized clinic workspace first.');
    const isCurrent = workspaceRevision.capture();
    const path = `businesses/${businessId}/clinic_expenses`;
    await deleteDocument(path, await directoryDocumentId(path, id));
    if (isCurrent()) set(state => ({ expenses: state.expenses.filter(record => record.id !== id) }));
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
