import { createHash, timingSafeEqual } from 'node:crypto';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { runRecurringQueue } from '@/lib/recurring/manage';
import { SaleError, saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';
export const maxDuration = 60;
const digest = (value: string) => createHash('sha256').update(value).digest();

export async function GET(request: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret || secret.length < 16) throw new SaleError(503, 'The recurring schedule runner is unavailable.');
    if (!timingSafeEqual(digest(request.headers.get('Authorization') ?? ''), digest(`Bearer ${secret}`))) {
      throw new SaleError(401, 'Unauthorized schedule runner.');
    }
    return Response.json(await runRecurringQueue(getFirestore(getFirebaseAdmin())));
  } catch (error) {
    return saleErrorResponse(error, 'Recurring schedule runner failed:', 'Could not run the recurring schedule queue.');
  }
}
