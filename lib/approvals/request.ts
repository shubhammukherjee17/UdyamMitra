import { z } from 'zod';
import { recordExpenseRequest } from '@/lib/expenses/request';
import { purchaseRequest } from '@/lib/purchases/bill';

export const workspaceId = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const decision = z.object({
  businessId: workspaceId, action: z.enum(['approve', 'reject']), approvalId: z.uuid(),
  note: z.string().trim().max(500),
}).strict();
const policy = z.object({
  businessId: workspaceId, action: z.literal('policy'), required: z.boolean(),
}).strict();
const submission = z.discriminatedUnion('kind', [
  z.object({ action: z.literal('submit'), kind: z.literal('purchases'), input: purchaseRequest }).strict(),
  z.object({ action: z.literal('submit'), kind: z.literal('expenses'), input: recordExpenseRequest }).strict(),
]);

export const approvalRequest = z.union([submission, decision, policy]).superRefine((value, context) => {
  if (value.action === 'reject' && !value.note) {
    context.addIssue({ code: 'custom', path: ['note'], message: 'Enter a reason for rejecting this request.' });
  }
});

export type ApprovalRequest = z.infer<typeof approvalRequest>;
export type Submission = Extract<ApprovalRequest, { action: 'submit' }>;
export type ApprovalKind = Submission['kind'];

export interface ApprovalRow {
  id: string;
  kind: ApprovalKind;
  status: 'pending' | 'approved' | 'rejected';
  title: string;
  amount: number;
  date: string;
  details: string[];
  requestedBy: string;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  recordId?: string;
}

export interface BusinessAuditEvent {
  id: string;
  actor: string;
  action: string;
  at: string;
  outcome: 'accepted' | 'rejected' | 'denied';
  reference: string;
  detail: string;
}
