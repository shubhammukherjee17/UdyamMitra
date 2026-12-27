import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { command, control } from '@/lib/finance/control';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to view financial history.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again.');
    const parsed = command.safeParse(await readSalesBody(request, 4096));
    if (!parsed.success) throw new SaleError(400, 'Invalid request. Changes require a reason of 4–500 characters.');
    const business = getFirestore(app).collection('businesses').doc(parsed.data.businessId);
    return Response.json(await control(business, user.uid, parsed.data), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return saleErrorResponse(error, 'Financial history failed:', 'Could not complete the request. Refresh and verify the latest history.');
  }
}
