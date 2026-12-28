import { expireReceipts } from '@/lib/account/review';
import { privacyDeadline } from '@/lib/account/privacy';
import { monitoredJob } from '@/lib/firebase/cronMonitor';
import { runHealthQueue } from '@/lib/health/monitor';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  return monitoredJob(request, 'health', async db => {
    const [counts, privacy, expiredReceipts] = await Promise.all([runHealthQueue(db), privacyDeadline(db), expireReceipts(db)]);
    return { ...counts, privacy, expiredReceipts };
  });
}
