'use client';

import { ReportSnapshotView } from '@/components/reports/ReportSnapshotView';
import { useAuth } from '@/hooks/useAuth';

export default function PrivateReportPage() {
  const { businessId } = useAuth();
  return <ReportSnapshotView mode="private" businessId={businessId} />;
}
