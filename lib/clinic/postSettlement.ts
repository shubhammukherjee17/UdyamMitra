import { runPosting } from '@/lib/transactions/runPosting';
import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { asRecord, clinicActor, clinicRecord, requireClinicEditor } from '@/lib/clinic/server';
import {
  clinicBalanceDue, clinicCents, clinicNetTotal, clinicPaymentSlots, clinicPaymentStatus, reconcileClinicBills,
  type ClinicSettlementRequest, type ClinicSettlementResult,
} from '@/lib/clinic/settlement';
import { SaleError } from '@/lib/sales/server';
import type { ClinicAuditLog, ClinicBill, ClinicPaymentRecord, Patient } from '@/types/clinic';

export async function postClinicSettlement(db: Firestore, user: { uid: string; name?: unknown }, input: ClinicSettlementRequest): Promise<ClinicSettlementResult> {
  const business = db.collection('businesses').doc(input.businessId);
  const bills = business.collection('clinic_bills');
  const patients = business.collection('clinic_patients');
  const payments = business.collection('clinic_payments');
  const receipt = business.collection('_clinicSettlementRequests').doc(input.requestId);
  const paymentRef = payments.doc(`settlement-${input.requestId}`);
  const auditRef = business.collection('clinic_audits').doc(paymentRef.id);
  const timestamp = new Date().toISOString();
  const signature = createHash('sha256').update(JSON.stringify({ uid: user.uid, ...input })).digest('hex');
  let cents = 0;
  if (input.action !== 'cancel') {
    try {
      cents = clinicCents(input.amount);
      if (!cents) throw new Error('Enter at least ₹0.01.');
    } catch (error) {
      throw new SaleError(400, (error as Error).message);
    }
  }

  return runPosting(db, async tx => {
    const actorRole = await requireClinicEditor(tx, business, user.uid);
    const previous = await tx.get(receipt);
    if (previous.exists) {
      if (previous.get('signature') !== signature) throw new SaleError(409, 'Retry with the original settlement details.');
      const [billDoc, patientDoc, paymentDoc, auditDoc] = await tx.getAll(
        bills.doc(previous.get('billKey')), patients.doc(previous.get('patientKey')), paymentRef, auditRef);
      const bill = asRecord<ClinicBill>(billDoc);
      const patient = asRecord<Patient>(patientDoc);
      const audit = asRecord<ClinicAuditLog>(auditDoc);
      if (!bill || !patient || !audit) throw new SaleError(409, 'The saved settlement records are unavailable.');
      return { bill, patient, payment: asRecord<ClinicPaymentRecord>(paymentDoc), audit };
    }

    const billDoc = await clinicRecord(tx, bills, input.billId, 'The clinic bill');
    const saved = asRecord<ClinicBill>(billDoc)!;
    if (!saved.patientId) throw new SaleError(409, 'The bill is missing its patient assignment.');
    if (saved.paymentStatus === 'cancelled' || saved.paymentStatus === 'refunded') {
      throw new SaleError(409, 'This bill has already been cancelled or fully refunded.');
    }
    const [patientDoc, patientBills, oldPayments] = await Promise.all([
      clinicRecord(tx, patients, saved.patientId, 'The patient'),
      tx.get(bills.where('patientId', '==', saved.patientId)),
      tx.get(payments.where('patientId', '==', saved.patientId)),
    ]);
    let ledger: ClinicBill[], slots: ReturnType<typeof clinicPaymentSlots>;
    try {
      ledger = reconcileClinicBills(
        patientBills.docs.map(snapshot => asRecord<ClinicBill>(snapshot)!),
        oldPayments.docs.map(snapshot => asRecord<ClinicPaymentRecord>(snapshot)!),
        true,
      );
      slots = clinicPaymentSlots(ledger.find(row => row.id === saved.id) ?? saved);
    } catch {
      throw new SaleError(409, 'The saved payment records need reconciliation before this bill can be changed.');
    }
    const { total, paid, refunded, netPaid, due } = slots;
    if (input.action === 'collect' && cents > due) throw new SaleError(409, 'Payment cannot exceed the current balance due.');
    if (input.action === 'refund' && cents > netPaid) throw new SaleError(409, 'Refund cannot exceed the remaining collected amount.');
    if (input.action === 'cancel' && netPaid > 0) throw new SaleError(409, 'Record a refund for the remaining collected amount before cancellation.');

    const collected = paid + (input.action === 'collect' ? cents : 0);
    const credited = refunded + (input.action === 'refund' ? cents : 0);
    const changes: Partial<ClinicBill> = {
      settlementVersion: 1, amountPaid: collected / 100,
      balanceDue: input.action === 'cancel' ? 0 : (total - collected) / 100,
      paymentStatus: input.action === 'cancel' ? 'cancelled' : clinicPaymentStatus(total, collected, credited),
      ...(input.action === 'refund' ? { refundAmount: credited / 100, refundReason: input.reason, refundDate: timestamp } : {}),
      ...(input.action === 'cancel' ? { cancelledReason: input.reason, cancelledAt: timestamp } : {}),
    };
    const bill = { ...saved, ...changes };
    const updatedLedger = ledger.map(row => row.id === bill.id ? bill : row);
    const patient = {
      ...asRecord<Patient>(patientDoc)!, updatedAt: timestamp,
      totalSpent: updatedLedger.reduce((sum, row) => sum + Math.round(clinicNetTotal(row) * 100), 0) / 100,
      outstandingBalance: updatedLedger.reduce((sum, row) => sum + Math.round(clinicBalanceDue(row) * 100), 0) / 100,
    };
    const actor = clinicActor(user);
    const payment: ClinicPaymentRecord | undefined = input.action === 'cancel' ? undefined : {
      id: paymentRef.id, billId: bill.id, billNumber: bill.billNumber, patientId: bill.patientId, patientName: bill.patientName,
      amount: cents / 100, kind: input.action === 'refund' ? 'refund' : 'payment', paymentMethod: input.paymentMethod,
      ...(input.transactionRef ? { transactionRef: input.transactionRef } : {}),
      paymentDate: timestamp, recordedBy: actor,
      notes: input.action === 'refund' ? input.reason : input.notes || 'Outstanding payment collection',
    };
    const audit: ClinicAuditLog = {
      id: auditRef.id, timestamp, actorName: actor, actorUid: user.uid, actorRole, resource: input.action === 'cancel' ? 'Billing' : 'Payment',
      action: input.action === 'collect' ? 'collected_payment' : input.action === 'refund' ? 'issued_refund' : 'cancelled_bill',
      details: input.action === 'cancel' ? `Cancelled bill #${bill.billNumber}. Reason: ${input.reason}` :
        `${input.action === 'collect' ? 'Collected' : 'Refunded'} ₹${(cents / 100).toFixed(2)} on bill #${bill.billNumber}` +
        (input.action === 'refund' ? `. Reason: ${input.reason}` : ''),
    };

    tx.update(billDoc.ref, changes);
    tx.update(patientDoc.ref, { totalSpent: patient.totalSpent, outstandingBalance: patient.outstandingBalance, updatedAt: timestamp });
    if (payment) tx.create(paymentRef, payment);
    tx.create(auditRef, audit);
    tx.create(receipt, { signature, billKey: billDoc.id, patientKey: patientDoc.id });
    return { bill, patient, payment, audit };
  });
}
