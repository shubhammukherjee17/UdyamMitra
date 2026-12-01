import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { saleRequest } from '@/lib/sales/invoice';
import { saveInvoice } from '@/lib/sales/saveInvoice';
import { readSalesBody, SaleError } from '@/lib/sales/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to save an invoice.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to save an invoice.');
    const input = saleRequest.safeParse(await readSalesBody(request, 64 * 1024));
    if (!input.success) throw new SaleError(400, 'Check the customer, dates, and invoice line values.');
    return Response.json(await saveInvoice(getFirestore(app), user.uid, input.data));
  } catch (error) {
    if (error instanceof SaleError) return Response.json({ error: error.message }, { status: error.status });
    console.error('Sales invoice save failed:', error);
    return Response.json({ error: 'Could not save the invoice. Try again.' }, { status: 503 });
  }
}
