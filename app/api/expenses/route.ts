import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { expenseRequest } from '@/lib/expenses/request';
import { postExpense } from '@/lib/expenses/post';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { auditBusinessDenial } from '@/lib/approvals/audit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to manage expenses.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to manage expenses.');
    const input = expenseRequest.safeParse(await readSalesBody(request, 64 * 1024));
    if (!input.success) throw new SaleError(400, 'Check the expense fields and try again.');
    const db = getFirestore(app);
    try {
      return Response.json(await postExpense(db, user.uid, input.data));
    } catch (error) {
      await auditBusinessDenial(db.collection('businesses').doc(input.data.businessId), user.uid,
        input.data.action === 'record' ? 'Record expense' : 'Remove expenses',
        input.data.action === 'record' ? input.data.requestId : '', error);
      throw error;
    }
  } catch (error) {
    return saleErrorResponse(error, 'Expense write failed:', 'Could not update expenses. Try again.');
  }
}
