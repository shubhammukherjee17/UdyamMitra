import { z } from 'zod';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { monitor } from '@/lib/health/monitor';

export const maxDuration = 60;
const query = z.strictObject({
  businessId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  action: z.enum(['status', 'run', 'enable', 'disable']),
});

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to view financial health.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again.');
    const parsed = query.safeParse(await readSalesBody(request, 2048));
    if (!parsed.success) throw new SaleError(400, 'Invalid health request.');
    const business = getFirestore(app).collection('businesses').doc(parsed.data.businessId);
    return Response.json(await monitor(business, user.uid, parsed.data.action), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return saleErrorResponse(error, 'Financial health check failed:', 'Could not complete the check. Try again.');
  }
}
