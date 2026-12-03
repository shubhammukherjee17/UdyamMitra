import { differenceInCalendarDays, isValid, parseISO } from 'date-fns';
import { z } from 'zod';
import type { ClinicAuditLog, ClinicBill, ClinicPaymentRecord, Patient } from '@/types/clinic';

const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const base = z.object({ businessId: id, requestId: z.uuid(), billId: id });
export const clinicPaymentMethod = z.enum(['Cash', 'UPI', 'Credit Card', 'Debit Card', 'Bank Transfer', 'Cheque', 'Other']);
const amount = z.number().positive().max(1_000_000_000);
const reason = z.string().trim().min(1).max(500);
const payment = z.object({
  amount, paymentMethod: clinicPaymentMethod, transactionRef: z.string().trim().max(100).optional(),
});
export const clinicSettlementRequest = z.discriminatedUnion('action', [
  base.merge(payment).extend({ action: z.literal('collect'), notes: z.string().trim().max(500).optional() }).strict(),
  base.merge(payment).extend({ action: z.literal('refund'), reason }).strict(),
  base.extend({ action: z.literal('cancel'), reason }).strict(),
]);
export type ClinicSettlementRequest = z.infer<typeof clinicSettlementRequest>;
export type ClinicSettlementInput = {
  [Action in ClinicSettlementRequest['action']]: Omit<Extract<ClinicSettlementRequest, { action: Action }>, 'businessId'>;
}[ClinicSettlementRequest['action']];
export type ClinicSettlementResult = {
  bill: ClinicBill; patient: Patient; payment?: ClinicPaymentRecord; audit: ClinicAuditLog;
};

export function clinicCents(value: number) {
  const cents = Math.round(value * 100);
  if (value < 0 || !Number.isSafeInteger(cents) || Math.abs(value - cents / 100) > 1e-9) {
    throw new Error('Use a nonnegative amount with up to two decimal places.');
  }
  return cents;
}

export function clinicPaymentSlots(bill: ClinicBill) {
  const total = clinicCents(bill.grandTotal);
  const paid = clinicCents(bill.amountPaid);
  const refunded = clinicCents(bill.refundAmount ?? 0);
  if (refunded > paid || paid > total) throw new Error('The saved payment and refund amounts do not reconcile.');
  return { total, paid, refunded, netPaid: paid - refunded, due: total - paid };
}

export function clinicPaymentStatus(total: number, paid: number, refunded: number): ClinicBill['paymentStatus'] {
  if (total > 0 && refunded === total) return 'refunded';
  if (paid === total) return 'paid';
  return paid > refunded ? 'partially_paid' : 'pending';
}

export function clinicNetPaid(bill: ClinicBill) {
  return Math.max(0, Math.round((bill.amountPaid - (bill.refundAmount ?? 0)) * 100) / 100);
}

export function clinicPaymentValue(payment: ClinicPaymentRecord) {
  return payment.kind === 'refund' ? -payment.amount : payment.amount;
}

export function clinicNetTotal(bill: ClinicBill) {
  return bill.paymentStatus === 'cancelled' ? 0 : Math.max(0, Math.round((bill.grandTotal - (bill.refundAmount ?? 0)) * 100) / 100);
}

export function clinicBalanceDue(bill: ClinicBill) {
  return bill.paymentStatus === 'cancelled' || bill.paymentStatus === 'refunded' ? 0 : bill.balanceDue;
}

export function clinicBillAge(date: string, today: Date) {
  const issueDate = parseISO(date.slice(0, 10));
  return isValid(issueDate) ? Math.max(0, differenceInCalendarDays(today, issueDate)) : 0;
}

// Older collection forms saved a payment record without updating the bill.
export function reconcileClinicBills(bills: ClinicBill[], payments: ClinicPaymentRecord[], strict = false) {
  const legacy = new Map<string, number>();
  for (const payment of payments) {
    if (payment.kind || typeof payment.billId !== 'string' || payment.id === payment.billId.replace(/^bill-/, 'pay-')) continue;
    const cents = Math.round(payment.amount * 100);
    if (!Number.isSafeInteger(cents) || cents <= 0) continue;
    legacy.set(payment.billId, (legacy.get(payment.billId) ?? 0) + cents);
  }
  return bills.map(bill => {
    if (bill.settlementVersion || bill.paymentStatus === 'cancelled') return bill;
    const additional = legacy.get(bill.id);
    if (!additional) return bill;
    try {
      const { paid, refunded, total } = clinicPaymentSlots(bill);
      if (paid + additional > total) throw new Error('Older collections exceed the saved bill total.');
      return { ...bill, amountPaid: (paid + additional) / 100, balanceDue: (total - paid - additional) / 100,
        paymentStatus: clinicPaymentStatus(total, paid + additional, refunded) };
    } catch (error) {
      if (strict) throw error;
      return bill;
    }
  });
}
