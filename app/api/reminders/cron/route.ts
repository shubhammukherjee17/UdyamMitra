import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { requireCronSecret } from '@/lib/firebase/cronAuth';
import { runReminderQueue } from '@/lib/reminders/runner';
import { saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    requireCronSecret(request, 'The reminder runner is unavailable.');
    return Response.json(await runReminderQueue(getFirestore(getFirebaseAdmin())));
  } catch (error) {
    return saleErrorResponse(error, 'Reminder runner failed:', 'Could not run the reminder queue.');
  }
}
