import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { quotationRequest } from '@/lib/sales/invoice';
import { saveInvoice } from '@/lib/sales/saveInvoice';
import { saveQuotation } from '@/lib/sales/saveQuotation';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to manage quotations.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to manage quotations.');
    const input = quotationRequest.safeParse(await readSalesBody(request, 64 * 1024));
    if (!input.success) throw new SaleError(400, 'Check the quotation details.');
    const db = getFirestore(app);
    if (input.data.action === 'convert') return Response.json(await saveInvoice(db, user.uid, input.data));
    return Response.json({ quotation: await saveQuotation(db, user.uid, input.data) });
  } catch (error) {
    return saleErrorResponse(error, 'Sales quotation operation failed:', 'Could not save the quotation. Try again.');
  }
}
