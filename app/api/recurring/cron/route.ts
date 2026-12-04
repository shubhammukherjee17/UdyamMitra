import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { requireCronSecret } from '@/lib/firebase/cronAuth';
import { runRecurringQueue } from '@/lib/recurring/manage';
import { saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    requireCronSecret(request, 'The recurring schedule runner is unavailable.');
    return Response.json(await runRecurringQueue(getFirestore(getFirebaseAdmin())));
  } catch (error) {
    return saleErrorResponse(error, 'Recurring schedule runner failed:', 'Could not run the recurring schedule queue.');
  }
}
