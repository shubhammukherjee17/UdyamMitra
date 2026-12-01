import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { purchaseRequest } from '@/lib/purchases/bill';
import { savePurchaseBill } from '@/lib/purchases/saveBill';
import { readSalesBody, SaleError } from '@/lib/sales/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to post a purchase bill.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to post a purchase bill.');
    const input = purchaseRequest.safeParse(await readSalesBody(request, 64 * 1024));
    if (!input.success) throw new SaleError(400, 'Check the vendor, date, and bill line values.');
    return Response.json(await savePurchaseBill(getFirestore(app), user.uid, input.data));
  } catch (error) {
    if (error instanceof SaleError) return Response.json({ error: error.message }, { status: error.status });
    console.error('Purchase bill save failed:', error);
    return Response.json({ error: 'Could not save the purchase bill. Try again.' }, { status: 503 });
  }
}
