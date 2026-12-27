import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { receiptBucket } from '@/lib/expenses/receiptStorage';
import { manageRecovery, recoveryRequest } from '@/lib/workspace/recovery';

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to manage backups.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again.');
    const parsed = recoveryRequest.safeParse(await readSalesBody(request, 755000));
    if (!parsed.success) throw new SaleError(400, 'Invalid recovery request.');
    const result = await manageRecovery(getFirestore(app), user.uid, parsed.data, () => receiptBucket(app));
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return saleErrorResponse(error, 'Recovery operation failed:', 'Backup operation interrupted. Refresh and resume.');
  }
}
