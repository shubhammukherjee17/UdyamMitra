import { monitoredJob } from '@/lib/firebase/cronMonitor';
import { runBackupQueue } from '@/lib/workspace/recovery';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { receiptBucket } from '@/lib/expenses/receiptStorage';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  return monitoredJob(request, 'recovery', db => runBackupQueue(db, () => receiptBucket(getFirebaseAdmin())));
}
