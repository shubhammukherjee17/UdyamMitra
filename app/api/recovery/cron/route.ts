import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { requireCronSecret } from '@/lib/firebase/cronAuth';
import { receiptBucket } from '@/lib/expenses/receiptStorage';
import { runBackupQueue } from '@/lib/workspace/recovery';
import { saleErrorResponse } from '@/lib/sales/server';

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    requireCronSecret(request, 'Backup runner unavailable.');
    const app = getFirebaseAdmin();
    const counts = await runBackupQueue(getFirestore(app), () => receiptBucket(app));
    return Response.json(counts, { status: counts.failed ? 503 : 200 });
  } catch (error) {
    return saleErrorResponse(error, 'Scheduled backup failed:', 'Could not run backup queue.');
  }
}
