import type { Metadata } from 'next';
import { ReportSnapshotView } from '@/components/reports/ReportSnapshotView';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function SharedReportPage() {
  return <ReportSnapshotView mode="shared" />;
}
