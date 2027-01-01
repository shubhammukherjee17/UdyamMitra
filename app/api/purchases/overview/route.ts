import { preparePurchases, readPurchaseTotals } from '@/lib/purchases/purchaseIndex';
import { z } from 'zod';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, requireLedgerAccess, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { normalizeSearch, searchInvoices } from '@/lib/sales/salesIndex';
import { returnCalendarDay } from '@/lib/transactions/returns';

const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const schema = z.strictObject({
  businessId: id,
  exact: z.boolean().optional(),
  compact: z.boolean().optional(),
  term: z.string().max(300).transform(normalizeSearch).pipe(z.string().min(1)).optional(),
  after: z.strictObject({ date: z.string().max(64), id: z.string().min(1).max(1500).regex(/^[^/]+$/) }).optional(),
});

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to view purchases.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to view purchases.');
    const input = schema.safeParse(await readSalesBody(request, 8192));
    if (!input.success) throw new SaleError(400, 'Invalid purchase query.');
    const { businessId, term, after } = input.data;
    const db = getFirestore(app);
    const business = db.collection('businesses').doc(businessId);
    const substring = !!term && !input.data.exact;
    const deadline = Date.now() + 6000;
    let ready = false;
    for (let batch = 0; batch < (substring ? 8 : 1); batch++) {
      ready = await db.runTransaction(async tx => {
        await requireLedgerAccess(tx, business, user.uid, 'purchases', 'view');
        return preparePurchases(tx, business, substring);
      });
      if (ready || request.signal.aborted || Date.now() >= deadline) break;
    }
    if (!ready) return Response.json({ indexing: true }, { status: 202 });
    const result = term ? await searchInvoices(business, term, after, true, {
      exact: input.data.exact, compact: input.data.compact,
    })
      : await readPurchaseTotals(business, returnCalendarDay().slice(0, 7));
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return saleErrorResponse(error, 'Purchase query failed:', 'Could not load purchases. Try again.');
  }
}
