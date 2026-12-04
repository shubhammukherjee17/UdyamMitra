import { clinicBalanceDue, clinicNetTotal, clinicPaymentValue } from '@/lib/clinic/settlement';
import type { ClinicBill, ClinicDoctor, ClinicExpense, ClinicPaymentRecord, ClinicPurchaseBill } from '@/types/clinic';

const dayFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short' });
const cents = (amount: number | undefined) => typeof amount === 'number' && Number.isFinite(amount) ? Math.round(amount * 100) : 0;

export function clinicDate(value: string | Date) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dayFormatter.format(date);
}

export function clinicExpiry(expiryDate: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return 'No expiry date';
  const expiry = new Date(expiryDate);
  if (Number.isNaN(expiry.getTime()) || expiry.toISOString().slice(0, 10) !== expiryDate) return 'No expiry date';
  const days = (expiry.getTime() - Date.parse(today)) / 86_400_000;
  return days < 0 ? 'Expired' : days <= 60 ? 'Near Expiry' : 'Within Date';
}

export function clinicFinance(
  bills: ClinicBill[], payments: ClinicPaymentRecord[], purchases: ClinicPurchaseBill[], expenses: ClinicExpense[], day?: string,
) {
  const inPeriod = (date: string) => !day || clinicDate(date) === day;
  const postedBills = bills.filter(bill => bill.paymentStatus !== 'cancelled' && inPeriod(bill.date));
  let collections = 0;
  let refunds = 0;
  const recorded = new Map<string, { collected: number; refunded: number }>();
  for (const payment of payments) {
    const totals = recorded.get(payment.billId) ?? { collected: 0, refunded: 0 };
    const amount = cents(clinicPaymentValue(payment));
    if (amount < 0) {
      totals.refunded -= amount;
      if (inPeriod(payment.paymentDate)) refunds -= amount;
    } else {
      totals.collected += amount;
      if (inPeriod(payment.paymentDate)) collections += amount;
    }
    recorded.set(payment.billId, totals);
  }
  for (const bill of bills) {
    const totals = recorded.get(bill.id);
    // Earlier bills can contain initial payments without a corresponding receipt.
    if (bill.paymentStatus !== 'cancelled' && inPeriod(bill.date)) {
      collections += Math.max(0, cents(bill.amountPaid) - (totals?.collected ?? 0));
    }
    if (bill.refundDate && inPeriod(bill.refundDate)) {
      refunds += Math.max(0, cents(bill.refundAmount) - (totals?.refunded ?? 0));
    }
  }
  const purchaseOutflow = purchases.filter(purchase => inPeriod(purchase.invoiceDate))
    .reduce((sum, purchase) => sum + cents(purchase.amountPaid), 0);
  const expenseOutflow = expenses.filter(expense => inPeriod(expense.date))
    .reduce((sum, expense) => sum + cents(expense.amount), 0);

  return {
    postedBills,
    revenue: postedBills.reduce((sum, bill) => sum + cents(bill.grandTotal), 0) / 100,
    due: postedBills.reduce((sum, bill) => sum + cents(clinicBalanceDue(bill)), 0) / 100,
    collections: collections / 100,
    refunds: refunds / 100,
    inflow: (collections - refunds) / 100,
    purchaseOutflow: purchaseOutflow / 100,
    expenseOutflow: expenseOutflow / 100,
    outflow: (purchaseOutflow + expenseOutflow) / 100,
    netCash: (collections - refunds - purchaseOutflow - expenseOutflow) / 100,
  };
}

export function clinicDoctorPayouts(doctors: ClinicDoctor[], bills: ClinicBill[]) {
  const billed = new Map<string, { consultations: number; serviceRevenue: number }>();
  for (const bill of bills) {
    if (!bill.doctorId || bill.paymentStatus === 'cancelled') continue;
    const totals = billed.get(bill.doctorId) ?? { consultations: 0, serviceRevenue: 0 };
    let lineTotal = 0;
    let serviceNet = 0;
    for (const item of bill.items) {
      lineTotal += cents(item.totalAmount);
      if (item.type !== 'service') continue;
      totals.consultations += item.quantity;
      serviceNet += Math.max(0, cents(item.totalAmount) - cents(item.taxAmount));
    }
    // Allocate invoice-level discounts and refunds across the original invoice lines.
    if (lineTotal > 0) totals.serviceRevenue += Math.round(serviceNet * cents(clinicNetTotal(bill)) / lineTotal);
    billed.set(bill.doctorId, totals);
  }
  return doctors.map(doctor => {
    const { consultations, serviceRevenue } = billed.get(doctor.id) ?? { consultations: 0, serviceRevenue: 0 };
    const configured = doctor.commissionPercentage ?? (doctor as ClinicDoctor & { commissionPercent?: number }).commissionPercent ?? 0;
    const sharePercent = Math.max(0, Math.min(100, configured));
    const payable = Math.round(serviceRevenue * sharePercent / 100);
    return {
      id: doctor.id, name: doctor.name, specialization: doctor.specialization, consultations,
      sharePercent, revenue: serviceRevenue / 100, payable: payable / 100, retained: (serviceRevenue - payable) / 100,
    };
  });
}

export function clinicGstSummary(bills: ClinicBill[], purchases: ClinicPurchaseBill[], month: string) {
  const summarize = (lines: Iterable<{ taxRate: number; taxAmount: number; totalAmount: number }>) => {
    const byRate = new Map<number, { base: number; tax: number }>();
    for (const line of lines) {
      const rate = line.taxRate || 0;
      const entry = byRate.get(rate) ?? { base: 0, tax: 0 };
      const tax = cents(line.taxAmount);
      entry.tax += tax;
      entry.base += cents(line.totalAmount) - tax;
      byRate.set(rate, entry);
    }
    const rows = [...byRate].sort(([a], [b]) => a - b)
      .map(([rate, { base, tax }]) => ({ rate, base: base / 100, tax: tax / 100 }));
    const totalTax = [...byRate.values()].reduce((sum, entry) => sum + entry.tax, 0);
    return { rows, totalTax };
  };
  const outward = summarize(bills.filter(bill => bill.paymentStatus !== 'cancelled' && clinicDate(bill.date).startsWith(month))
    .flatMap(bill => bill.items));
  const inward = summarize(purchases.filter(purchase => clinicDate(purchase.invoiceDate).startsWith(month))
    .flatMap(purchase => purchase.items));
  return {
    outward: outward.rows, inward: inward.rows, outwardTax: outward.totalTax / 100, inwardTax: inward.totalTax / 100,
    difference: (outward.totalTax - inward.totalTax) / 100,
  };
}
