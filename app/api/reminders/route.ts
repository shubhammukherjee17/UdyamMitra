import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { listReminders, manageReminders } from '@/lib/reminders/manage';
import { reminderRequest, reminderWorkspaceId } from '@/lib/reminders/model';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

async function session(request: Request) {
  const token = readBearerToken(request);
  if (!token) throw new SaleError(401, 'Sign in to access reminders.');
  const app = getFirebaseAdmin();
  const user = await verifyRequestToken(app, token);
  if (!user) throw new SaleError(401, 'Sign in again to access reminders.');
  return { db: getFirestore(app), uid: user.uid };
}

export async function GET(request: Request) {
  try {
    const { db, uid } = await session(request);
    const params = new URL(request.url).searchParams;
    const business = reminderWorkspaceId.safeParse(params.get('businessId'));
    const after = params.get('after');
    if (!business.success || (after !== null && !reminderWorkspaceId.safeParse(after).success)) throw new SaleError(400, 'Check the reminders filters.');
    return Response.json(await listReminders(db, uid, business.data, after), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return saleErrorResponse(error, 'Reminders lookup failed:', 'Could not load reminders. Try again.');
  }
}

export async function POST(request: Request) {
  try {
    const { db, uid } = await session(request);
    const parsed = reminderRequest.safeParse(await readSalesBody(request, 4096));
    if (!parsed.success) throw new SaleError(400, parsed.error.issues[0]?.message ?? 'Check the reminder settings.');
    return Response.json(await manageReminders(db, uid, parsed.data));
  } catch (error) {
    return saleErrorResponse(error, 'Reminder action failed:', 'Could not update reminders. Try again.');
  }
}
