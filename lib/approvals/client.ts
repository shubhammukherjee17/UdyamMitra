import { auth } from '@/lib/firebase/config';
import type { ApprovalRequest, ApprovalRow, BusinessAuditEvent } from '@/lib/approvals/request';

export type ApprovalPage = {
  owner: boolean;
  required: boolean;
  next: string | null;
  requests?: ApprovalRow[];
  events?: BusinessAuditEvent[];
};

export async function approvalsFetch<T>(params: URLSearchParams | ApprovalRequest, signal?: AbortSignal): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to access approvals.');
  const token = await user.getIdToken();
  const reading = params instanceof URLSearchParams;
  const response = await fetch(reading ? `/api/approvals?${params}` : '/api/approvals', {
    method: reading ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: reading ? undefined : JSON.stringify(params),
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not access approvals.');
  return result as T;
}

export function requestedApproval(event?: React.BaseSyntheticEvent) {
  return (event?.nativeEvent as SubmitEvent | undefined)?.submitter?.getAttribute('value') === 'request-approval';
}
