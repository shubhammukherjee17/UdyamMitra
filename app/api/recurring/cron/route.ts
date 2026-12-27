import { monitoredJob } from '@/lib/firebase/cronMonitor';
import { runRecurringQueue } from '@/lib/recurring/manage';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  return monitoredJob(request, 'recurring', runRecurringQueue);
}
