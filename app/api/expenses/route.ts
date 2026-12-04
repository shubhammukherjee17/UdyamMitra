import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { expenseRequest } from '@/lib/expenses/request';
import { postExpense } from '@/lib/expenses/post';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';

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
    return Response.json(await postExpense(getFirestore(app), user.uid, input.data));
  } catch (error) {
    return saleErrorResponse(error, 'Expense write failed:', 'Could not update expenses. Try again.');
  }
}
