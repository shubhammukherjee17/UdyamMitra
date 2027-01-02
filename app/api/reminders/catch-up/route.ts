import { reminderJob } from '@/lib/reminders/job';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  return reminderJob(request, true);
}
