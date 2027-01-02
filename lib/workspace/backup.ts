import { createHash } from 'node:crypto';
import { FieldValue, type DocumentData, type DocumentReference, type Firestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { archiveDocumentLimit } from '@/lib/workspace/exportModel';
import { decodeBackupDocument, encodeBackupValue, signWorkspaceBackup, type BackupArchive } from '@/lib/workspace/backupCodec';
import { receiptStoragePath, type receiptBucket } from '@/lib/expenses/receiptStorage';
import { receiptTarget, validateReceipt, type ExpenseReceipt } from '@/lib/expenses/receipt';
import { SaleError } from '@/lib/sales/server';
import { OWNER_PERMISSIONS } from '@/types/team';

// Access grants, support tickets and delivery credentials are tied to the source workspace.
export const collections = [
  '_financialHistory', '_financialActions',
  'transactions', 'sales', 'purchases', 'parties', 'items', 'godowns', 'expenses', 'expenseCategories', 'bank_accounts',
  'stock_transfers', 'stock_adjustments', 'stock_operations', 'contact_import_keys', 'item_import_keys', 'item_barcodes', '_bankMatches',
  '_saleRequests', '_purchaseRequests', '_expenseRequests', '_returnRequests', 'recurring_schedules', 'business_approvals',
  'collection_followups', 'business_audit', '_businessPolicies', 'reminder_alerts', 'reminder_runs', '_reminderSchedules', '_reminderStock',
  '_accountantSchedules', 'accountant_exports', 'gst_documents', '_gstDocumentKeys', 'clinic_bills', 'clinic_patients', 'clinic_doctors', 'clinic_services',
  'clinic_inventory', 'clinic_suppliers', 'clinic_expenses', 'clinic_purchases', 'clinic_payments', 'clinic_stock_adjustments',
  'clinic_audits', 'clinic_settings', '_clinicBillRequests', '_clinicSettlementRequests', '_clinicOperationRequests', '_clinicPurchaseNumbers',
];
export const bankCollections = ['statements', 'statement_rows'];
const receiptBudget = 2 * 1024 * 1024;
type Bucket = ReturnType<typeof receiptBucket>;
type StoredReceipt = ExpenseReceipt & { sha256: string };
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const validPathPart = (part: string) => !!part && part !== '.' && part !== '..' && !/^__.*__$/.test(part);

export function allowedPath(path: string) {
  const parts = path.split('/');
  if (!parts.every(validPathPart)) return false;
  return (parts.length === 2 && (collections.includes(parts[0]) || parts[0] === 'report_snapshots')) ||
    (parts.length === 4 && parts[0] === 'bank_accounts' && bankCollections.includes(parts[2]));
}

export function storedReceipt(data: DocumentData, businessId: string, expenseId: string): StoredReceipt | null {
  const attachment = data.receiptAttachment as StoredReceipt | undefined;
  if (!attachment) return null;
  if (attachment.state !== 'ready' || !receiptTarget.safeParse({ businessId, expenseId, receiptId: attachment.id }).success ||
    !attachment.id || !Number.isInteger(attachment.size) || attachment.size < 1 || !/^[a-f0-9]{64}$/.test(attachment.sha256)) {
    throw new SaleError(409, 'Finish any in-progress or invalid receipt attachments before backing up.');
  }
  return attachment;
}

export async function createWorkspaceBackup(workspace: DocumentReference, uid: string, getBucket: () => Bucket) {
  const db = workspace.firestore;
  const snapshot = await db.runTransaction(async tx => {
    const business = await tx.get(workspace);
    if (business.get('ownerId') !== uid) throw new SaleError(403, 'Only the workspace owner can download a backup.');
    const docs: { path: string; doc: QueryDocumentSnapshot }[] = [];
    const add = (rows: QueryDocumentSnapshot[], prefix: string) => {
      if (docs.length + rows.length > archiveDocumentLimit) {
        throw new SaleError(413, 'The in-app workspace backup supports up to 400 records.');
      }
      for (const doc of rows) docs.push({ path: `${prefix}/${doc.id}`, doc });
    };
    for (const name of collections) {
      add((await tx.get(workspace.collection(name).limit(archiveDocumentLimit + 1 - docs.length))).docs, name);
    }
    for (const account of docs.filter(row => row.doc.ref.parent.id === 'bank_accounts')) {
      for (const name of bankCollections) {
        add((await tx.get(account.doc.ref.collection(name).limit(archiveDocumentLimit + 1 - docs.length))).docs, `${account.path}/${name}`);
      }
    }
    const reports = db.collection('report_snapshots').where('businessId', '==', workspace.id).limit(archiveDocumentLimit + 1 - docs.length);
    add((await tx.get(reports)).docs, 'report_snapshots');
    return { workspace: encodeBackupValue(business.data()), docs };
  }, { readOnly: true });

  const documents = [];
  const receipts: BackupArchive['receipts'] = [];
  let cumulativeBytes = 0;
  for (const { path, doc } of snapshot.docs) {
    const data = doc.data();
    if (path.startsWith('expenses/')) {
      const attachment = storedReceipt(data, workspace.id, doc.id);
      if (attachment) {
        cumulativeBytes += attachment.size;
        if (cumulativeBytes > receiptBudget) throw new SaleError(413, 'This backup exceeds the 2 MiB receipt attachment limit.');
        const file = getBucket().file(receiptStoragePath(workspace.id, doc.id, attachment.id));
        const [bytes] = await file.download();
        if (bytes.length !== attachment.size || sha(bytes) !== attachment.sha256) {
          throw new SaleError(409, 'A receipt changed while the backup was being prepared. Try again.');
        }
        receipts.push({ expenseId: doc.id, id: attachment.id, bytes: bytes.toString('base64') });
      }
    }
    if (path.startsWith('report_snapshots/')) delete data.shareId;
    documents.push({ path, data: encodeBackupValue(data) });
  }
  await assertSourceOwner(workspace, uid);
  return signWorkspaceBackup({ version: 1, owner: uid, sourceId: workspace.id, workspace: snapshot.workspace, documents, receipts });
}

async function assertSourceOwner(workspace: DocumentReference, uid: string) {
  const source = await workspace.get();
  if (source.exists && source.get('ownerId') !== uid) throw new SaleError(403, 'The backup belongs to another workspace owner.');
}

export function prepareRestoredDocument(path: string, data: DocumentData, destination: string, uid: string, now: string) {
  if ('businessId' in data) data.businessId = destination;
  if (path.startsWith('report_snapshots/')) {
    delete data.shareId;
    data.businessId = destination;
  }
  if (path.startsWith('recurring_schedules/') && data.status === 'active') {
    delete data.nextRunAt;
    data.status = 'cancelled';
    data.cancelledAt = now;
    data.cancelledBy = uid;
  }
  // Restored workspaces must opt in again. Drop the previous owner's private digest.
  if (path === '_reminderSchedules/owner-daily') return { enabled: false };
  if (path.startsWith('_reminderSchedules/')) {
    data.preferences = { ...data.preferences, invoices: false, stock: false };
    delete data.progress;
    delete data.lease;
    delete data.wakeAt;
  }
  if (path.startsWith('_accountantSchedules/')) {
    data.enabled = false;
    delete data.wakeAt;
  }
  if (path.startsWith('business_approvals/') && data.status === 'pending') {
    data.status = 'rejected';
    data.decision = { decidedBy: uid, decidedAt: now, decisionNote: 'Closed during workspace recovery.' };
  }
  if (path.startsWith('business_approvals/') && data.submission?.input) data.submission.input.businessId = destination;
  return data;
}

export async function restoreWorkspaceBackup(db: Firestore, uid: string, requestId: string, archive: BackupArchive, getBucket: () => Bucket) {
  if (archive.owner !== uid) throw new SaleError(403, 'The backup belongs to another workspace owner.');
  if (archive.documents.length > archiveDocumentLimit || !archive.documents.every(row => allowedPath(row.path)) ||
    new Set(archive.documents.map(row => row.path)).size !== archive.documents.length) {
    throw new SaleError(400, 'The backup contains unsupported or duplicated records.');
  }
  const source = db.collection('businesses').doc(archive.sourceId);
  const destination = db.collection('businesses').doc();
  const profile = db.collection('users').doc(uid);
  const operation = db.collection('_workspaceRestores').doc(sha(`${uid}:${requestId}`));
  const fingerprint = sha(JSON.stringify(archive));
  function existingBusiness(existing: DocumentData | undefined) {
    if (!existing) return null;
    if (existing.fingerprint !== fingerprint) throw new SaleError(409, 'This restore request was already used.');
    return existing.businessId as string;
  }
  const previous = existingBusiness((await operation.get()).data());
  if (previous) return { businessId: previous };
  await assertSourceOwner(source, uid);
  if (!(await profile.get()).exists) throw new SaleError(403, 'Set up your account before restoring a workspace.');

  const now = new Date().toISOString();
  const documents = archive.documents.map(({ path, data }) => ({
    path, data: prepareRestoredDocument(path, decodeBackupDocument(data), destination.id, uid, now),
  }));
  const files = new Map(archive.receipts.map(row => [row.expenseId, row]));
  const uploaded: string[] = [];
  let published = false;
  let attemptedCommit = false;
  try {
    for (const { path, data } of documents.filter(row => row.path.startsWith('expenses/'))) {
      const expenseId = path.split('/')[1];
      const receipt = storedReceipt(data, destination.id, expenseId);
      if (!receipt) continue;
      const record = files.get(expenseId);
      if (record?.id !== receipt.id) throw new SaleError(400, 'The backup is missing a receipt file.');
      files.delete(expenseId);
      const bytes = Buffer.from(record.bytes, 'base64');
      if (sha(bytes) !== receipt.sha256 || bytes.length !== receipt.size) throw new SaleError(400, 'The backup contains a damaged receipt file.');
      validateReceipt(bytes, receipt.name, receipt.contentType);
      const target = receiptStoragePath(destination.id, expenseId, receipt.id);
      uploaded.push(target);
      await getBucket().file(target).save(bytes, { resumable: false, preconditionOpts: { ifGenerationMatch: 0 },
        metadata: { contentType: receipt.contentType, cacheControl: 'private, no-store', metadata: { sha256: receipt.sha256 } } });
    }
    if (files.size) throw new SaleError(400, 'The backup contains a receipt with no expense.');
    attemptedCommit = true;
    const businessId = await db.runTransaction(async tx => {
      const [actor, currentSource, saved] = await tx.getAll(profile, source, operation);
      const already = existingBusiness(saved.data());
      if (already) return already;
      if (!actor.exists || (currentSource.exists && currentSource.get('ownerId') !== uid)) {
        throw new SaleError(403, 'You no longer have access to restore this workspace.');
      }
      const business = decodeBackupDocument(archive.workspace);
      tx.create(destination, { ...business, id: destination.id, ownerId: uid, createdAt: now,
        name: `${String(business.name || 'Workspace').slice(0, 120)} (restored)` });
      tx.create(destination.collection('members').doc(uid), { uid, status: 'active', role: 'owner', permissions: OWNER_PERMISSIONS,
        email: actor.get('email') ?? '', displayName: actor.get('name') ?? 'Owner', invitedBy: 'system', createdAt: now, updatedAt: now });
      for (const { path, data } of documents) {
        const target = path.startsWith('report_snapshots/') ? db.collection('report_snapshots').doc() : db.doc(`${destination.path}/${path}`);
        tx.create(target, data);
      }
      tx.update(profile, { currentBusinessId: destination.id, businesses: FieldValue.arrayUnion({ businessId: destination.id, role: 'owner' }) });
      tx.create(operation, { fingerprint, businessId: destination.id, at: now });
      return destination.id;
    });
    published = businessId === destination.id;
    return { businessId };
  } finally {
    if (!published && uploaded.length) {
      const mayDelete = !attemptedCommit || await operation.get().then(result => result.get('businessId') !== destination.id).catch(() => false);
      if (mayDelete) await Promise.allSettled(uploaded.map(target => getBucket().file(target).delete({ ignoreNotFound: true })));
    }
  }
}
