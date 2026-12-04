import type { DocumentReference, Transaction } from 'firebase-admin/firestore';
import type { BusinessAuditEvent } from '@/lib/approvals/request';
import { SaleError } from '@/lib/sales/server';

export function writeBusinessAudit(tx: Transaction, business: DocumentReference,
  event: Omit<BusinessAuditEvent, 'id' | 'at'>) {
  tx.create(business.collection('business_audit').doc(), { ...event, at: new Date().toISOString() });
}

export function approvalPolicy(business: DocumentReference) {
  return business.collection('_businessPolicies').doc('approvals');
}

export async function requireDirectPosting(tx: Transaction, business: DocumentReference, uid: string, requestId: string) {
  const [workspace, policy, approval] = await tx.getAll(
    business, approvalPolicy(business), business.collection('business_approvals').doc(requestId),
  );
  if (approval.exists) throw new SaleError(409, 'This request already belongs to the approval queue.');
  if (policy.get('required') === true && workspace.get('ownerId') !== uid) {
    throw new SaleError(403, 'Owner approval is required. Choose Request approval on the form.');
  }
}

export async function auditBusinessDenial(business: DocumentReference, actor: string, action: string, reference: string, error: unknown) {
  if (!(error instanceof SaleError) || error.status !== 403) return;
  await business.firestore.runTransaction(async tx => {
    const [workspace, membership] = await tx.getAll(business, business.collection('members').doc(actor));
    const status = membership.get('status');
    if (!workspace.exists || (workspace.get('ownerId') !== actor &&
      (!membership.exists || (status !== undefined && status !== 'active')))) return;
    writeBusinessAudit(tx, business, { actor, action, reference, outcome: 'denied', detail: error.message });
  });
}
