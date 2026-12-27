import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { requireCronSecret } from '@/lib/firebase/cronAuth';
import { runHealthQueue } from '@/lib/health/monitor';
import { saleErrorResponse } from '@/lib/sales/server';

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    requireCronSecret(request, 'Health monitoring is unavailable.');
    const result = await runHealthQueue(getFirestore(getFirebaseAdmin()));
    return Response.json(result, { status: result.failed ? 503 : 200 });
  } catch (error) {
    return saleErrorResponse(error, 'Health queue failed:', 'Could not run monitoring.');
  }
}
