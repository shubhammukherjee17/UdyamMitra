import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { purchaseRequest } from '@/lib/purchases/bill';
import { savePurchaseBill } from '@/lib/purchases/saveBill';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { auditBusinessDenial } from '@/lib/approvals/audit';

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
    const db = getFirestore(app);
    try {
      return Response.json(await savePurchaseBill(db, user.uid, input.data));
    } catch (error) {
      await auditBusinessDenial(db.collection('businesses').doc(input.data.businessId), user.uid,
        input.data.billId ? 'Update purchase bill' : 'Post purchase bill', input.data.requestId, error);
      throw error;
    }
  } catch (error) {
    return saleErrorResponse(error, 'Purchase bill save failed:', 'Could not save the purchase bill. Try again.');
  }
}
