import { monitoredJob } from '@/lib/firebase/cronMonitor';
import { runReminderQueue } from '@/lib/reminders/runner';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  return monitoredJob(request, 'reminders', runReminderQueue);
}
