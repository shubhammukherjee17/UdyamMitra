import { createHash, randomUUID } from 'node:crypto';
import { runIdempotentTransaction } from '@/lib/firebase/idempotentTransaction';
import type { DocumentReference, Transaction as FirestoreTransaction, Firestore } from 'firebase-admin/firestore';
import { gstDocumentCollection, gstPortalPayload, gstStatusId, type GstDocument, type GstDocumentRequest, type GstKind, type GstPreparation } from '@/lib/gst/documents';
import { requireLedgerAccess, SaleError } from '@/lib/sales/server';
import { scheduleDay } from '@/lib/recurring/schedule';
import type { Transaction } from '@/types';

async function access(tx: FirestoreTransaction, business: DocumentReference, uid: string, level: 'edit' | 'view') {
  await requireLedgerAccess(tx, business, uid, 'sales', level);
  await requireLedgerAccess(tx, business, uid, 'parties', 'view');
}

async function prepare(tx: FirestoreTransaction, business: DocumentReference, input: GstPreparation, today: string) {
  const [businessDoc, invoiceDoc] = await tx.getAll(business, business.collection('transactions').doc(input.invoiceId));
  if (!invoiceDoc.exists) throw new SaleError(404, 'Sales invoice not found.');
  const invoice = { ...invoiceDoc.data(), id: invoiceDoc.id } as Transaction;
  if (invoice.type !== 'sale_invoice' || !invoice.partyId || invoice.partyId === 'walk-in') {
    throw new SaleError(400, 'Choose a sales invoice linked to a registered customer.');
  }
  const buyer = await tx.get(business.collection('parties').doc(invoice.partyId));
  if (buyer.get('type') !== 'customer') throw new SaleError(409, 'The customer record is unavailable.');
  const ids = [...new Set(invoice.items?.map(item => item.itemId).filter(Boolean) ?? [])];
  const items = ids.length ? await tx.getAll(...ids.map(id => business.collection('items').doc(id))) : [];
  const types = new Map(items.map(item => [item.id, item.get('type') as string | undefined]));
  const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  const supplier = { gstin: text(businessDoc.get('gstin')).toUpperCase(), name: text(businessDoc.get('name')) };
  const customer = { gstin: text(buyer.get('gstin')).toUpperCase(), name: text(buyer.get('name')) };
  try {
    const payload = gstPortalPayload(input, invoice, supplier, customer, today, invoice.items?.map(item => types.get(item.itemId)) ?? []);
    return { payload, supplier, invoice };
  } catch (error) {
    throw new SaleError(400, (error as Error).message);
  }
}

export async function readGstDocument(db: Firestore, uid: string, businessId: string, invoiceId: string, kind: GstKind) {
  const business = db.collection('businesses').doc(businessId);
  return db.runTransaction(async tx => {
    await access(tx, business, uid, 'view');
    const record = await tx.get(business.collection(gstDocumentCollection).doc(gstStatusId(invoiceId, kind)));
    return (record.data() as GstDocument | undefined) ?? null;
  }, { readOnly: true });
}

export async function manageGstDocument(db: Firestore, uid: string, input: GstDocumentRequest, now = Date.now()) {
  const { kind, businessId, invoiceId } = input;
  const business = db.collection('businesses').doc(businessId);
  const reference = business.collection(gstDocumentCollection).doc(gstStatusId(invoiceId, kind));
  const today = scheduleDay(now, 'Asia/Kolkata');
  return runIdempotentTransaction(db, async tx => {
    await access(tx, business, uid, 'edit');
    const previous = (await tx.get(reference)).data() as GstDocument | undefined;
    if (input.action === 'prepare') {
      if (previous?.status === 'recorded') throw new SaleError(409, 'An official reference is already recorded for this invoice and document type.');
      const { seller, buyer, placeOfSupply, lines, vehicle, distance } = input;
      const { payload } = await prepare(tx, business, input, today);
      if (previous?.status === 'prepared' && samePayload(previous.payload, payload)) return previous;
      const next = { kind, status: 'prepared' as const, version: randomUUID(), payload,
        input: { seller, buyer, placeOfSupply, lines, ...(vehicle === undefined ? {} : { vehicle }), ...(distance === undefined ? {} : { distance }) } };
      tx.set(reference, { ...next, updatedBy: uid, updatedAt: now });
      return next;
    }
    if (!previous || previous.version !== input.version) throw new SaleError(409, 'This GST document changed. Reload it before recording a result.');
    if (input.action === 'reject') {
      if (previous.status === 'rejected' && previous.note === input.note) return previous;
      if (previous.status !== 'prepared') throw new SaleError(409, 'Only a prepared document can be marked rejected.');
      const next = { ...previous, status: 'rejected' as const, note: input.note };
      tx.set(reference, { ...next, updatedBy: uid, updatedAt: now });
      return next;
    }
    const value = input.reference.toLowerCase();
    if ((kind === 'einvoice' && (!/^[0-9a-f]{64}$/.test(value) || !input.acknowledgement)) ||
      (kind === 'eway' && (!/^\d{12}$/.test(value) || input.acknowledgement)) || input.date > today) {
      throw new SaleError(400, 'Enter the official portal reference, acknowledgement details and a valid date.');
    }
    const outcome = { reference: value, ...(input.acknowledgement ? { acknowledgement: input.acknowledgement } : {}), date: input.date };
    if (previous.status === 'recorded' && previous.outcome?.reference === outcome.reference &&
      previous.outcome?.date === outcome.date && previous.outcome?.acknowledgement === outcome.acknowledgement) return previous;
    if (previous.status !== 'prepared') throw new SaleError(409, 'Prepare a fresh draft before recording a portal result.');
    // Rebuild as of the reported generation date to allow a timely result to be recorded later.
    const { payload, supplier, invoice } = await prepare(tx, business, { ...previous.input, businessId, invoiceId, kind, action: 'prepare' }, input.date);
    if (!samePayload(payload, previous.payload)) throw new SaleError(409, 'Invoice or party data changed. Prepare a fresh draft before recording a result.');
    const day = invoice.date.slice(0, 10);
    const fy = Number(day.slice(0, 4)) - (day.slice(5, 7) < '04' ? 1 : 0);
    const key = (value: string) => createHash('sha256').update(value).digest('hex');
    const claims = business.collection('_gstDocumentKeys');
    const keys = [claims.doc(key(JSON.stringify([kind, supplier.gstin, fy, invoice.number.trim().toUpperCase()]))),
      claims.doc(key(JSON.stringify([kind, outcome.reference])))];
    if ((await tx.getAll(...keys)).some(doc => doc.exists && doc.get('invoiceId') !== invoiceId)) {
      throw new SaleError(409, 'Another invoice already uses this document number or portal reference.');
    }
    const next = { ...previous, status: 'recorded' as const, outcome };
    for (const claim of keys) tx.set(claim, { invoiceId, kind });
    tx.set(reference, { ...next, updatedBy: uid, updatedAt: now });
    return next;
  });
}

function samePayload(a: Record<string, unknown>, b: Record<string, unknown>) {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
}
