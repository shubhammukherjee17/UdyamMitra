import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { postReturn } from '@/lib/transactions/postReturn';
import { returnRequest } from '@/lib/transactions/returns';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to post a return.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to post a return.');
    const input = returnRequest.safeParse(await readSalesBody(request, 16 * 1024));
    if (!input.success) throw new SaleError(400, 'Check the return date and quantities.');
    return Response.json(await postReturn(getFirestore(app), user.uid, input.data));
  } catch (error) {
    return saleErrorResponse(error, 'Return posting failed:', 'Could not post the return. Try again.');
  }
}
