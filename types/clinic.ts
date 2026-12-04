export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'Unknown';
export type Gender = 'Male' | 'Female' | 'Other';

export type ClinicRole = 'Owner/Admin' | 'Receptionist' | 'Doctor' | 'Accountant' | 'Inventory Manager';

export interface EmergencyContact {
  name: string;
  relationship: string;
  phone: string; 
}

export interface Patient {
  id: string; // Internal ID
  uhid: string; // Unique Health ID (e.g. UHID-2026-0812)
  abhaId?: string;
  abhaStatus?: 'verified' | 'unlinked' | 'pending';
  name: string;
  age: number;
  gender: Gender;
  bloodGroup: BloodGroup; 
  phone: string;
  email?: string;
  address?: string;
  gstin?: string;
  allergies: string[];
  chronicConditions: string[];
  emergencyContact?: EmergencyContact;
  notes?: string;
  totalSpent?: number;
  outstandingBalance?: number;
  lastVisitDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClinicDoctor {
  id: string;
  name: string;
  specialization: string;
  regNo: string;
  consultationFee: number;
  commissionPercentage: number; // e.g. 70 for 70% doctor share
  phone: string;
  email: string;
  isActive: boolean;
  totalConsultations?: number;
  totalRevenueGenerated?: number;
  createdAt: string;
}

export type ClinicServiceCategory =
  | 'Consultation'
  | 'Procedure'
  | 'Diagnostics'
  | 'Pharmacy'
  | 'Dressing'
  | 'Nursing'
  | 'Other';

export interface ClinicService {
  id: string;
  name: string;
  category: ClinicServiceCategory;
  defaultPrice: number;
  taxRate: number; // 0, 5, 12, 18
  doctorId?: string; // Optional doctor association
  doctorName?: string;
  isActive: boolean;
}

export type ClinicPaymentMethod =
  | 'Cash'
  | 'UPI'
  | 'Credit Card'
  | 'Debit Card'
  | 'Bank Transfer'
  | 'Cheque'
  | 'Other';

export type ClinicPaymentStatus =
  | 'paid'
  | 'partially_paid'
  | 'pending'
  | 'refunded'
  | 'cancelled';

export interface ClinicBillItem {
  id: string;
  itemId?: string; // Optional reference to inventory item or service
  name: string;
  type: 'service' | 'medicine' | 'consumable';
  quantity: number;
  unitPrice: number;
  discount: number; // Percentage or fixed amount
  taxRate: number; // 0, 5, 12, 18
  taxAmount: number;
  totalAmount: number;
  batchNumber?: string;
  expiryDate?: string;
}

export interface ClinicBill {
  id: string;
  billNumber: string; // e.g. CLN-2026-00128
  date: string; // ISO date
  patientId: string;
  patientName: string;
  patientPhone: string;
  patientAge?: number;
  patientGender?: Gender;
  patientUhid?: string;
  patientAddress?: string;
  patientGstin?: string;
  doctorId?: string;
  doctorName?: string;
  items: ClinicBillItem[];
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  paymentMethod: ClinicPaymentMethod;
  paymentStatus: ClinicPaymentStatus;
  transactionRef?: string;
  notes?: string;
  createdAt: string;
  createdBy?: string;
  refundAmount?: number;
  refundReason?: string;
  refundDate?: string;
  cancelledAt?: string;
  cancelledReason?: string;
  settlementVersion?: 1;
}

export interface ClinicPaymentRecord {
  id: string;
  billId: string;
  billNumber: string;
  patientId: string;
  patientName: string;
  amount: number;
  kind?: 'payment' | 'refund';
  paymentMethod: ClinicPaymentMethod;
  transactionRef?: string;
  paymentDate: string; // ISO
  recordedBy: string;
  notes?: string;
}

export type ClinicInventoryCategory =
  | 'Tablets'
  | 'Capsules'
  | 'Syrups'
  | 'Injections'
  | 'Ointments'
  | 'Consumables'
  | 'Equipment'
  | 'Diagnostics'
  | 'Other';

export interface ClinicInventoryItem {
  id: string;
  name: string;
  sku: string;
  category: ClinicInventoryCategory;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD
  purchasePrice: number;
  sellingPrice: number; // MRP
  currentStock: number;
  reorderLevel: number;
  supplierId?: string;
  supplierName?: string;
  taxRate: number; // 0, 5, 12, 18
  unit: string; // e.g. Strip, Bottle, Vial, Box, Pcs
  coldChainRequired?: boolean;
  rackLocation?: string;
  createdAt: string;
}

export interface ClinicStockAdjustment {
  id: string;
  date: string; // ISO
  itemId: string;
  itemName: string;
  batchNumber?: string;
  type: 'add' | 'reduce';
  quantity: number;
  reason: 'Purchase' | 'Sale' | 'Damaged' | 'Expired' | 'Audit Correction' | 'Return' | 'Other';
  notes?: string;
  recordedBy: string;
}

export interface ClinicSupplier {
  id: string;
  name: string;
  contactPerson?: string;
  phone: string;
  email: string;
  gstin?: string;
  address: string;
  outstandingBalance: number;
  totalPurchases?: number;
  createdAt: string;
}

export interface ClinicPurchaseBillItem {
  id: string;
  itemId?: string;
  itemName: string;
  category: ClinicInventoryCategory;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
}

export interface ClinicPurchaseBill {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierGstin?: string;
  invoiceNumber: string; // Supplier's bill number e.g. AMS-45821
  invoiceDate: string;
  items: ClinicPurchaseBillItem[];
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  status: 'paid' | 'partially_paid' | 'pending';
  paymentMethod?: ClinicPaymentMethod;
  notes?: string;
  createdAt: string;
}

export type ClinicExpenseCategory =
  | 'Medicines'
  | 'Medical Supplies'
  | 'Equipment'
  | 'Rent'
  | 'Electricity'
  | 'Internet'
  | 'Staff Salaries'
  | 'Doctor Payouts'
  | 'Maintenance'
  | 'Cleaning'
  | 'Marketing'
  | 'Software'
  | 'Professional Fees'
  | 'Transportation'
  | 'Miscellaneous';

export interface ClinicExpense {
  id: string;
  date: string; // ISO
  category: ClinicExpenseCategory;
  amount: number;
  paymentMethod: ClinicPaymentMethod;
  paidTo: string;
  receiptNumber?: string;
  notes?: string;
  createdAt: string;
}

export interface ClinicAuditLog {
  id: string;
  timestamp: string; // ISO
  actorName: string;
  actorUid?: string;
  actorRole: ClinicRole | 'Clinic staff';
  action: 'created_bill' | 'updated_bill' | 'collected_payment' | 'issued_refund' | 'cancelled_bill' | 'adjusted_stock' | 'recorded_purchase' | 'recorded_expense' | 'updated_doctor' | 'updated_settings' | 'added_patient';
  resource: 'Billing' | 'Payment' | 'Inventory' | 'Purchases' | 'Expenses' | 'Doctors' | 'Patients' | 'Settings';
  details: string;
}

export interface ClinicSettings {
  clinicName: string;
  doctorInCharge: string;
  tagline: string;
  regNumber: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  billPrefix: string;
  defaultTaxRate: number;
  upiId: string;
  termsAndConditions: string;
  activeRole: ClinicRole;
}

export type AppointmentStatus =
  | 'scheduled'
  | 'checked_in'
  | 'in_consultation'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type AppointmentType = 'consultation' | 'follow_up' | 'procedure' | 'emergency';

export interface Appointment {
  id: string;
  tokenNumber: number;
  patientId: string;
  patientName: string;
  patientPhone: string;
  patientUhid: string;
  doctorId: string;
  doctorName: string;
  department: string;
  room?: string;
  date: string;
  timeSlot: string;
  type: AppointmentType;
  isWalkIn: boolean;
  status: AppointmentStatus;
  chiefComplaints?: string;
  estimatedWaitMinutes?: number;
  reminderSent?: boolean;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'doctor' | 'nurse' | 'receptionist' | 'pharmacist' | 'lab_tech' | 'admin';
  specialization?: string;
  registrationNumber?: string;
  commissionPercentage?: number;
  activeShift?: 'Morning (8 AM - 2 PM)' | 'Evening (2 PM - 8 PM)' | 'Night (8 PM - 8 AM)' | 'General (9 AM - 5 PM)';
  isOnDuty: boolean;
  avatarUrl?: string;
}

