import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { collections } from '@/lib/collections/manage';
import { query } from '@/lib/collections/model';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

async function session(request: Request) {
  const token = readBearerToken(request);
  if (!token) throw new SaleError(401, 'Sign in to access collections.');
  const app = getFirebaseAdmin();
  const user = await verifyRequestToken(app, token);
  if (!user) throw new SaleError(401, 'Sign in again to access collections.');
  return { db: getFirestore(app), uid: user.uid };
}

export async function POST(request: Request) {
  try {
    const { db, uid } = await session(request);
    const parsed = query.safeParse(await readSalesBody(request, 4096));
    if (!parsed.success) throw new SaleError(400, 'Check the follow-up details.');
    return Response.json(await collections(db, uid, parsed.data), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return saleErrorResponse(error, 'Collections action failed:', 'Could not update collections. Try again.');
  }
}
