import { z } from 'zod';
import { getFirestore, FieldPath, Timestamp } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { returnCalendarDay } from '@/lib/transactions/returns';
import { addCalendarDays } from '@/lib/recurring/schedule';
import { accumulator, pack, postExpense, postSale, type PerformancePage } from '@/lib/reports/performance';
import type { Expense, Transaction } from '@/types';

const cursor = z.strictObject({
  date: z.string().max(64), id: z.string().max(1500).regex(/^[^/]+$/),
});
const schema = z.strictObject({
  businessId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
  after: z.strictObject({
    snapshot: z.number().int().positive(), end: z.iso.date(), expenses: z.boolean(), cursor: cursor.optional(),
  }).optional(),
});

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to view profitability.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again.');
    const parsed = schema.safeParse(await readSalesBody(request, 8192));
    if (!parsed.success) throw new SaleError(400, 'Invalid performance request.');
    const { businessId, days, after } = parsed.data;
    const db = getFirestore(app);
    const business = db.collection('businesses').doc(businessId);
    // Check current ownership on every request, even when resuming an older snapshot.
    const owner = await business.get();
    if (!owner.exists || owner.get('ownerId') !== user.uid) throw new SaleError(403, 'Owner access required.');
    const today = returnCalendarDay();
    const end = after?.end ?? today;
    if (after && (Math.abs(Date.now() - after.snapshot / 1000) > 3500000 || end > today || end < addCalendarDays(today, -1)))
      throw new SaleError(400, 'Refresh the report.');
    const snapshot = after?.snapshot ?? owner.readTime.seconds * 1000000 + Math.floor(owner.readTime.nanoseconds / 1000);
    const readTime = new Timestamp(Math.floor(snapshot / 1000000), (snapshot % 1000000) * 1000);
    const start = addCalendarDays(end, 1 - days), prior = addCalendarDays(start, -days);
    const book = accumulator();
    let expenses = after?.expenses ?? false, position = after?.cursor;
    const deadline = Date.now() + 6000;
    let count = 0, done = false;
    do {
      const base = expenses ? business.collection('expenses').select('date', 'categoryName', 'categoryId',
        'amount', 'isInventoryLoss', 'paymentMethod', 'lostItemId', 'lostItemName') :
        business.collection('transactions').where('type', 'in', ['sale_invoice', 'sales_credit_note'])
          .select('date', 'type', 'status', 'items', 'partyId', 'partyName', 'subTotal', 'discountTotal', 'taxAmountTotal', 'grandTotal');
      const size = expenses ? 250 : 100;
      const page = base.where('date', '>=', prior).where('date', '<', addCalendarDays(end, 1))
        .orderBy('date', 'desc').orderBy(FieldPath.documentId(), 'desc').limit(size);
      const query = position ? page.startAfter(position.date, position.id) : page;
      const result = await db.runTransaction(tx => tx.get(query), { readOnly: true, readTime });
      for (const doc of result.docs) {
        const row = doc.data();
        const period = row.date >= start ? 'current' : 'prior';
        if (expenses) postExpense(book, row as Expense, period);
        else postSale(book, row as Transaction, period);
      }
      count += result.size;
      const tail = result.docs[size - 1];
      position = tail ? { date: tail.get('date'), id: tail.id } : undefined;
      if (!tail) {
        if (expenses) { done = true; break; }
        expenses = true;
      }
    } while (count < 1000 && book.products.size + book.customers.size + book.expenses.size < 1500 &&
      Date.now() < deadline && !request.signal.aborted);
    const next = done ? undefined : { snapshot, end, expenses, cursor: position };
    const page: PerformancePage = { ...pack(book), start, priorStart: prior, end, count, next };
    return Response.json(page, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return saleErrorResponse(error, 'Performance report failed:', 'Check recorded costs and invoice totals, then retry.');
  }
}
