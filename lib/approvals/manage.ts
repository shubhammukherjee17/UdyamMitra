import { runPosting } from '@/lib/transactions/runPosting';
import { createHash } from 'node:crypto';
import { runIdempotentTransaction } from '@/lib/firebase/idempotentTransaction';
import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';
import type { ApprovalRequest, ApprovalRow, BusinessAuditEvent, Submission } from '@/lib/approvals/request';
import { approvalPolicy, auditBusinessDenial, writeBusinessAudit } from '@/lib/approvals/audit';
import { recordApprovedExpense } from '@/lib/expenses/post';
import { isInventoryLossCategory } from '@/lib/expenses/request';
import { moneyPaise } from '@/lib/parties/ledger';
import { savePurchaseBill } from '@/lib/purchases/saveBill';
import { invoiceLine, invoicePayment, invoiceTotals, quantityUnits } from '@/lib/sales/invoice';
import { requireLedgerEdit, SaleError } from '@/lib/sales/server';
import { hasPermissionLevel } from '@/types/team';

async function reviewDetails(tx: Transaction, business: DocumentReference, submission: Submission) {
  if (submission.kind === 'purchases') {
    const { input } = submission;
    let amount;
    try {
      const totals = invoiceTotals(input.items.map(invoiceLine));
      invoicePayment(input.amountPaid, totals.totalCents);
      amount = totals.grandTotal;
    } catch (error) {
      throw new SaleError(400, (error as Error).message);
    }
    const vendor = input.partyId === 'walk-in' ? null : await tx.get(business.collection('parties').doc(input.partyId));
    if (vendor && vendor.get('type') !== 'vendor') throw new SaleError(400, 'Choose an existing vendor.');
    const ids = [...new Set(input.items.map(line => line.itemId).filter(Boolean))];
    const products = ids.length ? await tx.getAll(...ids.map(id => business.collection('items').doc(id))) : [];
    if (products.some(doc => !doc.exists)) throw new SaleError(400, 'An inventory item is unavailable.');
    const itemNames = new Map(products.map(doc => [doc.id, doc.get('name') as string]));
    return {
      title: `Purchase bill ${input.number}`, amount,
      details: [vendor?.get('name') ?? (input.vendorName || 'Walk-in Vendor'), `Paid at posting ₹${input.amountPaid}`,
        ...(input.billId ? [`Updates bill ${input.billId}`] : []), ...(input.orderId ? [`Receives order ${input.orderId}`] : []),
        ...input.items.map(line => `${itemNames.get(line.itemId) ?? line.name ?? 'Item'} · ${line.quantity} × ₹${line.rate} · Discount ₹${line.discount} · GST ${line.taxRate}%`)],
    };
  }
  const { input } = submission;
  const category = (await tx.get(business.collection('expenseCategories').doc(input.categoryId))).get('name');
  if (typeof category !== 'string' || isInventoryLossCategory(category) !== Boolean(input.loss)) {
    throw new SaleError(400, 'Choose a valid category for this expense.');
  }
  if (!input.loss) {
    if (input.amount === undefined || !input.paymentMethod) throw new SaleError(400, 'Enter an amount and payment method.');
    return { title: category, amount: input.amount, details: [input.paymentMethod, input.notes].filter(Boolean) };
  }
  const item = await tx.get(business.collection('items').doc(input.loss.itemId));
  const location = input.loss.godownId ? await tx.get(business.collection('godowns').doc(input.loss.godownId)) : null;
  const cost = input.loss.quantity * item.get('purchasePrice');
  if (item.get('type') !== 'product' || !Number.isFinite(cost) || cost < 0 || cost > 1_000_000_000 || (location && !location.exists)) {
    throw new SaleError(400, 'Choose an available product and location with a valid inventory loss value.');
  }
  try { quantityUnits(input.loss.quantity); } catch (error) { throw new SaleError(400, (error as Error).message); }
  return { title: category, amount: moneyPaise(cost) / 100,
    details: [`${input.loss.quantity} × ${item.get('name') ?? item.id} · ${location?.get('name') ?? 'Default stock'}`, input.notes].filter(Boolean) };
}

export async function manageApproval(db: Firestore, uid: string, request: ApprovalRequest) {
  const business = db.collection('businesses').doc(request.action === 'submit' ? request.input.businessId : request.businessId);
  const approvals = business.collection('business_approvals');
  const action = { submit: 'Requested approval', approve: 'Approved request', reject: 'Rejected request', policy: 'Changed approval policy' }[request.action];
  const reference = request.action === 'submit' ? request.input.requestId : request.action === 'policy' ? 'approvals' : request.approvalId;
  try {
    return await runIdempotentTransaction(db, async tx => {
      if (request.action === 'submit') {
        const { input, kind } = request;
        await requireLedgerEdit(tx, business, uid, kind);
        if (request.kind === 'expenses' && request.input.loss) await requireLedgerEdit(tx, business, uid, 'inventory');
        const ref = approvals.doc(input.requestId);
        const signature = createHash('sha256').update(JSON.stringify({ uid, request })).digest('hex');
        const receipt = business.collection(kind === 'purchases' ? '_purchaseRequests' : '_expenseRequests').doc(input.requestId);
        const [previous, posted] = await tx.getAll(ref, receipt);
        if (previous.exists) {
          if (previous.get('signature') !== signature) throw new SaleError(409, 'This approval request was already used.');
          return { approvalId: ref.id, status: previous.get('status') as ApprovalRow['status'] };
        }
        if (posted.exists) throw new SaleError(409, 'This record is already posted.');
        const details = await reviewDetails(tx, business, request);
        const createdAt = new Date().toISOString();
        tx.create(ref, { row: { ...details, id: ref.id, kind, date: input.date, requestedBy: uid, createdAt },
          createdAt, requestedBy: uid, status: 'pending', submission: request, signature });
        writeBusinessAudit(tx, business, { actor: uid, action, reference, outcome: 'accepted', detail: details.title });
        return { approvalId: ref.id, status: 'pending' };
      }

      const workspace = await tx.get(business);
      if (workspace.get('ownerId') !== uid) throw new SaleError(403, 'Only the workspace owner can make this decision.');
      if (request.action === 'policy') {
        const ref = approvalPolicy(business);
        if (((await tx.get(ref)).get('required') === true) !== request.required) {
          tx.set(ref, { required: request.required });
          writeBusinessAudit(tx, business, { actor: uid, action, reference, outcome: 'accepted',
            detail: request.required ? 'Staff postings require approval' : 'Staff may post directly' });
        }
        return { required: request.required };
      }

      const ref = approvals.doc(request.approvalId);
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new SaleError(404, 'Approval request not found.');
      const status = request.action === 'approve' ? 'approved' : 'rejected';
      if (snapshot.get('status') !== 'pending') {
        const previous = snapshot.get('decision');
        if (snapshot.get('status') === status && previous?.decisionNote === request.note) return { approvalId: ref.id, status };
        throw new SaleError(409, 'This request has already been decided.');
      }
      const row = snapshot.get('row') as ApprovalRow;
      const submission = snapshot.get('submission') as Submission;
      const decision: Partial<ApprovalRow> = { decidedBy: uid, decidedAt: new Date().toISOString(), decisionNote: request.note };
      if (request.action === 'approve') {
        if (submission.kind === 'purchases') {
          const saved = await savePurchaseBill(db, row.requestedBy, submission.input, { tx, actor: uid });
          if (saved.alreadyBilled) throw new SaleError(409, 'The purchase order is already fully received.');
          decision.recordId = saved.invoice.id;
        } else {
          const saved = await recordApprovedExpense(db, row.requestedBy, submission.input, tx, uid);
          if (saved.expense.amount !== row.amount) throw new SaleError(409, 'The expense amount changed. Reject this request and ask for a new one.');
          decision.recordId = saved.expense.id;
        }
      }
      tx.update(ref, { status, decision });
      writeBusinessAudit(tx, business, { actor: uid, action, reference,
        outcome: request.action === 'approve' ? 'accepted' : 'rejected', detail: request.note || row.title });
      return { approvalId: ref.id, status };
    });
  } catch (error) {
    await auditBusinessDenial(business, uid, action, reference, error);
    throw error;
  }
}

export async function listApprovals(db: Firestore, businessId: string, uid: string, tab: 'requests' | 'audit' | 'pending' | 'summary', after: string | null) {
  const business = db.collection('businesses').doc(businessId);
  return runPosting(db, async tx => {
    const [workspace, member, policy] = await tx.getAll(business, business.collection('members').doc(uid), approvalPolicy(business));
    const owner = workspace.get('ownerId') === uid;
    const active = member.exists && [undefined, 'active'].includes(member.get('status'));
    const permissions = member.get('permissions');
    const canView = (kind: ApprovalRow['kind']) => active && hasPermissionLevel(permissions, null, kind, 'view');
    if ((!owner && tab !== 'requests') || (!owner && !canView('purchases') && !canView('expenses'))) {
      throw new SaleError(403, 'You do not have access to this view.');
    }

    const collection = business.collection(tab === 'audit' ? 'business_audit' : 'business_approvals');
    // A small, owner-only preview. Never download submissions on the dashboard.
    if (tab === 'summary') {
      const pending = await tx.get(collection.where('status', '==', 'pending').select().limit(11));
      return { pending: Math.min(10, pending.size), more: pending.size > 10 };
    }
    let query = tab === 'pending' ? collection.where('status', '==', 'pending')
      : (owner ? collection : collection.where('requestedBy', '==', uid)).orderBy(tab === 'audit' ? 'at' : 'createdAt', 'desc');
    if (after) {
      const cursor = await tx.get(collection.doc(after));
      if (!cursor.exists || (tab === 'pending' && cursor.get('status') !== 'pending') || (!owner && cursor.get('requestedBy') !== uid)) throw new SaleError(400, 'This page is unavailable.');
      query = query.startAfter(cursor);
    }
    const page = await tx.get(query.limit(26));
    const documents = page.docs.slice(0, 25);
    const next = page.size > 25 ? documents.at(-1)?.id ?? null : null;
    if (tab === 'audit') {
      return { owner, required: policy.get('required') === true, next,
        events: documents.map(doc => ({ ...doc.data(), id: doc.id }) as BusinessAuditEvent) };
    }
    const requests = documents.flatMap(doc => {
      const row = doc.get('row') as ApprovalRow;
      return owner || canView(row.kind) ? [{ ...row, ...doc.get('decision'), status: doc.get('status') } as ApprovalRow] : [];
    });
    return { owner, required: policy.get('required') === true, next, requests };
  });
}
