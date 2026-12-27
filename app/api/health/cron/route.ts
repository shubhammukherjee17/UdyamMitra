import { monitoredJob } from '@/lib/firebase/cronMonitor';
import { runHealthQueue } from '@/lib/health/monitor';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  return monitoredJob(request, 'health', runHealthQueue);
}
