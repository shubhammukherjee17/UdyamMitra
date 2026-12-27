import { monitoredJob } from '@/lib/firebase/cronMonitor';
import { runAccountantQueue } from '@/lib/workspace/accountantExports';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  return monitoredJob(request, 'workspace-data', runAccountantQueue);
}
