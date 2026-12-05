import { z } from 'zod';
import { scheduleTimeZone } from '@/lib/recurring/schedule';

export const workspaceExportId = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const exportPeriod = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const archiveLimit = 4 * 1024 * 1024;
export const archiveDocumentLimit = 400;
export const exportRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('save'), businessId: workspaceExportId, enabled: z.boolean(), timeZone: scheduleTimeZone }),
  z.strictObject({ action: z.literal('run'), businessId: workspaceExportId }),
]);
export type ExportRequest = z.infer<typeof exportRequest>;
export type ExportStatus = { enabled: boolean; timeZone: string; nextPeriod?: string; lastFailure?: string;
  exports: { period: string; createdAt: number }[] };

export function shiftMonth(period: string, months: number) {
  const date = new Date(`${period}-01T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 7);
}
