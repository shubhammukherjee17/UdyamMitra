import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { gstDocId, gstDocumentRequest, gstKind } from '@/lib/gst/documents';
import { manageGstDocument, readGstDocument } from '@/lib/gst/manage';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';
const noStore = { 'Cache-Control': 'private, no-store' };

async function session(request: Request) {
  const token = readBearerToken(request);
  if (!token) throw new SaleError(401, 'Sign in to manage GST documents.');
  const app = getFirebaseAdmin();
  const user = await verifyRequestToken(app, token);
  if (!user) throw new SaleError(401, 'Sign in again to manage GST documents.');
  return { db: getFirestore(app), uid: user.uid };
}

export async function GET(request: Request) {
  try {
    const { db, uid } = await session(request);
    const query = new URL(request.url).searchParams;
    const business = gstDocId.safeParse(query.get('businessId'));
    const invoice = gstDocId.safeParse(query.get('invoiceId'));
    const kind = gstKind.safeParse(query.get('kind'));
    if (!business.success || !invoice.success || !kind.success) throw new SaleError(400, 'Choose a GST document.');
    return Response.json(await readGstDocument(db, uid, business.data, invoice.data, kind.data), { headers: noStore });
  } catch (error) {
    return saleErrorResponse(error, 'GST document lookup failed:', 'Could not load the GST document.');
  }
}

export async function POST(request: Request) {
  try {
    const { db, uid } = await session(request);
    const input = gstDocumentRequest.safeParse(await readSalesBody(request, 24 * 1024));
    if (!input.success) throw new SaleError(400, 'Check the address, PIN code, line classification or portal reference.');
    return Response.json(await manageGstDocument(db, uid, input.data), { headers: noStore });
  } catch (error) {
    return saleErrorResponse(error, 'GST document update failed:', 'Could not update the GST document.');
  }
}
