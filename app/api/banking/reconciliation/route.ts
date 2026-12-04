import { getFirestore } from 'firebase-admin/firestore';
import { reconciliationRequest } from '@/lib/banking/reconciliation';
import { saveReconciliation } from '@/lib/banking/saveReconciliation';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to reconcile a bank statement.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to reconcile a bank statement.');
    const parsed = reconciliationRequest.safeParse(await readSalesBody(request, 512 * 1024));
    if (!parsed.success) throw new SaleError(400, 'Check the statement balances, transaction rows, and selected movement.');
    return Response.json(await saveReconciliation(getFirestore(app), user.uid, parsed.data));
  } catch (error) {
    return saleErrorResponse(error, 'Bank reconciliation failed:', 'Could not save the bank reconciliation. Try again.');
  }
}
