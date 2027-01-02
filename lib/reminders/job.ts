import { monitoredJob } from '@/lib/firebase/cronMonitor';
import { reminderMetrics, runReminderQueue } from '@/lib/reminders/runner';

export function reminderJob(request: Request, recoveryOnly = false) {
  return monitoredJob(request, 'reminders', async db => {
    const metrics = reminderMetrics();
    const counts = await runReminderQueue(db, Date.now(), Date.now() + 42_000, metrics);
    return { ...counts, ...metrics };
  }, recoveryOnly);
}
