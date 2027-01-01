import { z } from 'zod';
import { FieldPath, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, requireLedgerAccess, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { returnCalendarDay } from '@/lib/transactions/returns';
import { addCalendarDays } from '@/lib/recurring/schedule';
import { evidence, type Evidence } from '@/lib/inventory/suppliers';
import { openSupply } from '@/lib/inventory/replenishment';
import { movementPage, accumulate, type Movement } from '@/lib/inventory/monitor';
import type { Transaction } from '@/types';

const schema = z.strictObject({
  businessId: z.string().max(128).regex(/^[A-Za-z0-9_-]+$/),
  orders: z.boolean().optional(),
  products: z.array(z.string().min(1).max(128).regex(/^[^/]+$/)).min(1).max(100).optional(),
  after: z.strictObject({
    date: z.string().max(64), id: z.string().min(1).max(1500).regex(/^[^/]+$/),
    snapshot: z.number().int().positive(),
  }).optional(),
});

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to review stock.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to review stock.');
    const input = schema.safeParse(await readSalesBody(request, 32768));
    if (!input.success) throw new SaleError(400, 'Invalid stock query.');
    const { businessId, after, orders, products } = input.data;
    if (orders && products) throw new SaleError(400, 'Choose one report.');
    const db = getFirestore(app);
    const business = db.collection('businesses').doc(businessId);
    const today = returnCalendarDay();
    // Authorize against current membership even on continuation pages.
    await db.runTransaction(async tx => {
      await requireLedgerAccess(tx, business, user.uid, 'inventory', 'view');
      await requireLedgerAccess(tx, business, user.uid, 'sales', 'view');
      if (orders || products) await requireLedgerAccess(tx, business, user.uid, 'purchases', 'view');
      if (products) await requireLedgerAccess(tx, business, user.uid, 'parties', 'view');
    });
    const size = products ? 100 : 200;
    // Open orders can predate the sales window. Read only active statuses,
    // then discard non-orders before returning product-level balances.
    const ledger = business.collection('transactions');
    const base = orders ? ledger.where('status', 'in', ['sent', 'partially_billed'])
      .orderBy(FieldPath.documentId()).select('type', 'status', 'items', 'orderReceivedUnits', 'dueDate').limit(size)
      : ledger
      .where('type', 'in', products ? ['purchase_invoice', 'purchase_order'] : ['sale_invoice', 'sales_credit_note'])
      .where('date', '>=', addCalendarDays(today, -179)).where('date', '<', addCalendarDays(today, 1))
      .orderBy('date', 'desc').orderBy(FieldPath.documentId(), 'desc')
      .select('type', 'date', 'status', 'items', ...(products ? ['partyId', 'dueDate', 'orderReceivedUnits',
        'returnedUnits', 'linkedPurchaseBillId', 'purchaseRevision', 'category', 'amountPaid'] : [])).limit(size);
    let cursor = after;
    let snapshot = after?.snapshot;
    if (snapshot && Math.abs(Date.now() - snapshot / 1000) > 3500000) throw new SaleError(400, 'Refresh stock monitoring.');
    const headers = { 'Cache-Control': 'private, no-store' };
    const ids = new Set(products);
    const activity = new Map<string, Movement>();
    let observations = 0;
    const combined: Evidence = { prices: [], timing: [], skipped: 0 };
    const deadline = Date.now() + 6000;
    let count = 0;
    // Amortize HTTP and authorization costs for sparse supplier and sales activity.
    // Release each raw batch before reading more at the original snapshot.
    do {
      const query = !cursor ? base : orders ? base.startAfter(cursor.id) : base.startAfter(cursor.date, cursor.id);
      const result = snapshot ? await db.runTransaction(tx => tx.get(query), { readOnly: true,
        readTime: new Timestamp(Math.floor(snapshot / 1000000), (snapshot % 1000000) * 1000),
      }) : await query.get();
      snapshot ??= result.readTime.seconds * 1000000 + Math.floor(result.readTime.nanoseconds / 1000);
      const tail = result.docs[size - 1];
      cursor = tail ? { date: orders ? '' : tail.get('date'), id: tail.id, snapshot } : undefined;
      count += result.size;
      const records = result.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Transaction);
      if (orders) return Response.json({ today, entries: [...openSupply(records, today)], count, next: cursor }, { headers });
      if (products) {
        const page = evidence(records, ids, today);
        combined.prices.push(...page.prices);
        combined.timing.push(...page.timing);
        combined.skipped += page.skipped;
      } else {
        for (const [id, movement] of movementPage(records, today)) {
          accumulate(activity, id, movement);
          observations += 1 + (movement.daily ? Object.keys(movement.daily).length : 0);
        }
      }
    } while (cursor && count < 1000 && combined.prices.length < 3000 && observations < 3000 && Date.now() < deadline && !request.signal.aborted);
    const report = products ? combined : { entries: [...activity] };
    return Response.json({ today, ...report, count, next: cursor }, { headers });
  } catch (error) {
    return saleErrorResponse(error, 'Stock monitoring failed:', 'Could not load stock activity. Try again.');
  }
}
