import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { paymentRequest } from '@/lib/sales/payment';
import { recordPayment } from '@/lib/sales/recordPayment';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to record a payment.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to record a payment.');
    const input = paymentRequest.safeParse(await readSalesBody(request, 4096));
    if (!input.success) throw new SaleError(400, 'Check the payment amount and invoice.');
    return Response.json(await recordPayment(getFirestore(app), user.uid, input.data, true));
  } catch (error) {
    return saleErrorResponse(error, 'Supplier payment save failed:', 'Could not record the payment. Try again.');
  }
}
