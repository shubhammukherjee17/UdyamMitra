import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { manageRecurringSchedule } from '@/lib/recurring/manage';
import { recurringRequest } from '@/lib/recurring/schedule';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to manage recurring schedules.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to manage recurring schedules.');
    const input = recurringRequest.safeParse(await readSalesBody(request, 8 * 1024));
    if (!input.success) throw new SaleError(400, input.error.issues.find(issue => issue.path[0] === 'timeZone')?.message ?? 'Check the schedule fields.');
    return Response.json(await manageRecurringSchedule(getFirestore(app), user.uid, input.data));
  } catch (error) {
    return saleErrorResponse(error, 'Recurring schedule request failed:', 'Could not update the recurring schedule. Try again.');
  }
}
