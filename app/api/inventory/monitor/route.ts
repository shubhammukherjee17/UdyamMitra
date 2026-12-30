import { z } from 'zod';
import { FieldPath, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, requireLedgerAccess, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { returnCalendarDay } from '@/lib/transactions/returns';
import { addCalendarDays } from '@/lib/recurring/schedule';
import { openSupply } from '@/lib/inventory/replenishment';
import { movementPage } from '@/lib/inventory/monitor';
import type { Transaction } from '@/types';

const schema = z.strictObject({
  businessId: z.string().max(128).regex(/^[A-Za-z0-9_-]+$/),
  orders: z.boolean().optional(),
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
    const input = schema.safeParse(await readSalesBody(request, 8192));
    if (!input.success) throw new SaleError(400, 'Invalid stock query.');
    const { businessId, after, orders } = input.data;
    const db = getFirestore(app);
    const business = db.collection('businesses').doc(businessId);
    const today = returnCalendarDay();
    // Authorize against current membership even on continuation pages.
    await db.runTransaction(async tx => {
      await requireLedgerAccess(tx, business, user.uid, 'inventory', 'view');
      await requireLedgerAccess(tx, business, user.uid, 'sales', 'view');
      if (orders) await requireLedgerAccess(tx, business, user.uid, 'purchases', 'view');
    });
    const size = 200;
    // Open orders can predate the sales window. Read only active statuses,
    // then discard non-orders before returning product-level balances.
    const ledger = business.collection('transactions');
    let query = orders ? ledger.where('status', 'in', ['sent', 'partially_billed'])
      .orderBy(FieldPath.documentId()).select('type', 'status', 'items', 'orderReceivedUnits', 'dueDate').limit(size)
      : ledger
      .where('type', 'in', ['sale_invoice', 'sales_credit_note'])
      .where('date', '>=', addCalendarDays(today, -179)).where('date', '<', addCalendarDays(today, 1))
      .orderBy('date', 'desc').orderBy(FieldPath.documentId(), 'desc')
      .select('type', 'date', 'status', 'items').limit(size);
    if (after) query = orders ? query.startAfter(after.id) : query.startAfter(after.date, after.id);
    const micro = after?.snapshot;
    if (micro && Math.abs(Date.now() - micro / 1000) > 3500000) throw new SaleError(400, 'Refresh stock monitoring.');
    const result = micro ? await db.runTransaction(tx => tx.get(query), { readOnly: true,
      readTime: new Timestamp(Math.floor(micro / 1000000), (micro % 1000000) * 1000),
    }) : await query.get();
    const snapshot = micro ?? result.readTime.seconds * 1000000 + Math.floor(result.readTime.nanoseconds / 1000);
    const tail = result.docs[size - 1];
    const records = result.docs.map(doc => doc.data() as Transaction);
    const entries = orders ? openSupply(records, today) : movementPage(records, today);
    return Response.json({ today, entries: [...entries], count: result.size,
      next: tail ? { date: orders ? '' : tail.get('date'), id: tail.id, snapshot } : undefined,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return saleErrorResponse(error, 'Stock monitoring failed:', 'Could not load stock activity. Try again.');
  }
}
