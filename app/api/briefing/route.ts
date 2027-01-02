import { z } from 'zod';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { briefingSettings, deliverBriefing } from '@/lib/reminders/briefingRunner';
import { reminderWorkspaceId } from '@/lib/reminders/model';

export const maxDuration = 60;
const schema = z.strictObject({
  businessId: reminderWorkspaceId,
  action: z.enum(['enable', 'disable', 'inbox', 'read']),
  day: z.iso.date().optional(),
});

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to view briefings.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again.');
    const parsed = schema.safeParse(await readSalesBody(request, 2048));
    if (!parsed.success || (parsed.data.action === 'read') !== !!parsed.data.day)
      throw new SaleError(400, 'Invalid briefing request.');
    const { action, businessId, day } = parsed.data;
    const business = getFirestore(app).collection('businesses').doc(businessId);
    let result = await briefingSettings(business, user.uid, action, day);
    if (result.pending && (action === 'enable' || action === 'inbox')) {
      await deliverBriefing(business, Date.now(), Date.now() + 10000, user.uid);
      result = await briefingSettings(business, user.uid, 'inbox');
    }
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return saleErrorResponse(error, 'Briefing unavailable', 'Unable to load the daily briefing.');
  }
}
