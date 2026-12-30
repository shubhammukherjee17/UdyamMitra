import { z } from 'zod';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError } from '@/lib/sales/server';
import { billing, gateway, BillingError } from '@/lib/billing/razorpay';
import { isPlan, type Plan } from '@/lib/billing/plans';

const businessId = z.string().max(128).regex(/^[A-Za-z0-9_-]+$/);
const schema = z.discriminatedUnion('action', [
  z.strictObject({ businessId, action: z.literal('create'), plan: z.custom<Plan>(isPlan), consent: z.literal(true) }),
  z.strictObject({ businessId, action: z.literal('refresh') }),
  z.strictObject({ businessId, action: z.literal('cancel'), id: z.string().max(100).regex(/^sub_[a-zA-Z0-9]+$/) }),
]);

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    const user = token && await verifyRequestToken(getFirebaseAdmin(), token);
    if (!user) throw new BillingError(401, 'Sign in again to manage billing.');
    const body = schema.safeParse(await readSalesBody(request, 2048));
    if (!body.success) throw new BillingError(400, 'Check your plan and consent.');
    const db = getFirestore(getFirebaseAdmin());
    const business = await db.collection('businesses').doc(body.data.businessId).get();
    if (business.get('ownerId') !== user.uid) throw new BillingError(403, 'Only the business owner can manage billing.');
    const api = gateway();
    if (!api) throw new BillingError(503, 'Razorpay test checkout is not configured yet. No payments can be taken.');
    const subscription = await billing(db, api, business.id, body.data);
    return Response.json({ subscription }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof BillingError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof SaleError) return Response.json({ error: 'Invalid request.' }, { status: 400 });
    return Response.json({ error: 'Cannot verify test subscription. Refresh status before retrying.' }, { status: 502 });
  }
}
