import { runPosting } from '@/lib/transactions/runPosting';
import { logChange, requireOpen, version } from '@/lib/finance/history';
import { createHash } from 'node:crypto';
import { numberIdentity, reserveNumber } from '@/lib/transactions/documentNumber';
import { writeBusinessAudit } from '@/lib/approvals/audit';
import { salesIndexRef, writeSalesIndex, type Amounts } from '@/lib/sales/salesIndex';
import type { Firestore, Transaction as FirestoreTransaction } from 'firebase-admin/firestore';
import type { Item, Party, Transaction } from '@/types';
import { invoiceLine, invoicePayment, invoiceTotals, quantityUnits, type QuotationConversion, type SaleRequest } from '@/lib/sales/invoice';
import { activeGodowns, planSaleStock, type Allocation } from '@/lib/sales/stock';
import { requireSalesEdit, SaleError } from '@/lib/sales/server';
import { invoicePaymentEntry } from '@/lib/sales/payment';
import { buildPartyLedger, hasReturns, moneyPaise } from '@/lib/parties/ledger';
import { itemDisplayName } from '@/lib/inventory/catalog';

type SaleInvoice = Omit<Transaction, 'id'> & { stockPosting?: Record<string, Allocation[]> };

export async function saveInvoice(
  db: Firestore, uid: string, request: SaleRequest | QuotationConversion,
  recurrence?: { tx: FirestoreTransaction; scheduleId?: string; correction?: { source: string; reason: string } },
): Promise<{ invoice: Transaction; payment?: Transaction; quotation?: Transaction }> {
  const business = db.collection('businesses').doc(request.businessId);
  const invoices = business.collection('transactions');
  const receipt = business.collection('_saleRequests').doc(request.requestId);
  const signature = createHash('sha256').update(JSON.stringify({ uid, ...request })).digest('hex');
  const date = new Date().toISOString();

  const write = async (tx: FirestoreTransaction) => {
    await requireSalesEdit(tx, business, uid);
    let input: SaleRequest;
    let quotation: Transaction | undefined;
    if ('action' in request) {
      const quoteDoc = await tx.get(invoices.doc(request.quotationId));
      quotation = quoteDoc.exists ? { ...quoteDoc.data(), id: quoteDoc.id } as Transaction : undefined;
      if (quotation?.type !== 'estimate' || !quotation.quotationStatus) throw new SaleError(404, 'Quotation not found.');
      if (quotation.quotationStatus === 'converted' && quotation.convertedInvoiceId) {
        const existing = await tx.get(invoices.doc(quotation.convertedInvoiceId));
        if (existing.get('type') !== 'sale_invoice' || existing.get('sourceQuotationId') !== quotation.id) {
          throw new SaleError(409, 'The linked invoice is unavailable.');
        }
        return { invoice: { ...existing.data(), id: existing.id } as Transaction, quotation };
      }
      if (quotation.quotationStatus !== 'accepted') throw new SaleError(409, 'Accept the quotation before converting it.');
      // GSTR-1 accepts invoice numbers up to 16 characters.
      const invoiceSuffix = BigInt(`0x${request.requestId.replaceAll('-', '')}`).toString(36).slice(-14).toUpperCase();
      input = {
        businessId: request.businessId, requestId: request.requestId, number: `Q-${invoiceSuffix}`,
        date: request.date, partyId: quotation.partyId, customerName: quotation.partyName,
        customerPhone: quotation.customerPhone, customerAddress: quotation.customerAddress, amountPaid: 0,
        items: quotation.items.map(({ itemId, quantity, rate, discount, taxRate }) => ({ itemId, quantity, rate, discount, taxRate })),
      };
    } else {
      input = request;
    }

    const invoiceRef = invoices.doc(input.invoiceId ?? input.requestId);
    let lineAmounts, totals, payment;
    try {
      if (input.dueDate && input.dueDate < input.date) throw new Error('The due date cannot precede the invoice date.');
      lineAmounts = input.items.map((line, index) => {
        try {
          return invoiceLine(line);
        } catch (error) {
          throw new Error(`Line ${index + 1}. ${(error as Error).message}`);
        }
      });
      totals = invoiceTotals(lineAmounts);
      payment = invoicePayment(input.amountPaid, totals.totalCents);
    } catch (error) {
      throw new SaleError(400, (error as Error).message);
    }
    const { subTotal, discountTotal, taxAmountTotal, grandTotal } = totals;

    const [previousRequest, snapshot, index] = await tx.getAll(receipt, invoiceRef, salesIndexRef(business, invoiceRef.id));
    const previous = snapshot.data() as SaleInvoice | undefined;
    if (previousRequest.exists) {
      if (previousRequest.get('signature') !== signature || !previous || previous.type !== 'sale_invoice') {
        throw new SaleError(409, 'This invoice request was already used.');
      }
      const paymentId = previousRequest.get('paymentId');
      const initialPayment = typeof paymentId === 'string' ? (await tx.get(invoices.doc(paymentId))).data() : undefined;
      return {
        invoice: { ...previous, id: invoiceRef.id },
        ...(initialPayment ? { payment: { ...initialPayment, id: paymentId } as Transaction } : {}),
      };
    }
    if (input.invoiceId) {
      if (!previous || previous.type !== 'sale_invoice') throw new SaleError(404, 'Sales invoice not found.');
      const gst = business.collection('gst_documents');
      const documents = await tx.getAll(gst.doc(`einvoice-${input.invoiceId}`), gst.doc(`eway-${input.invoiceId}`));
      if (documents.some(document => document.get('status') === 'recorded')) {
        throw new SaleError(409, 'An official GST reference is recorded. Review the portal correction workflow before changing this invoice.');
      }
      if (hasReturns(previous)) throw new SaleError(409, 'An invoice with posted returns cannot be edited.');
      if (previous.status === 'paid' || previous.status === 'partially_paid' || previous.status === 'cancelled' || previous.amountPaid > 0) {
        throw new SaleError(409, 'Only unpaid, active sales invoices can be edited.');
      }
      if (input.revision !== (previous.saleRevision ?? 0)) {
        throw new SaleError(409, 'The invoice changed. Reload it before editing.');
      }
    } else if (previous) {
      throw new SaleError(409, 'This invoice request was already used.');
    }

    await requireOpen(tx, business, input.date, ...(previous ? [previous.date] : []));
    const party = input.partyId === 'walk-in' ? null
      : (await tx.get(business.collection('parties').doc(input.partyId))).data() as Party | undefined;
    if (input.partyId !== 'walk-in' && party?.type !== 'customer') throw new SaleError(400, 'Choose an existing customer.');
    if (party?.creditLimit && party.creditLimit > 0) {
      const records = await tx.get(invoices.where('partyId', '==', input.partyId));
      const current = records.docs.filter(({ id }) => id !== invoiceRef.id)
        .map((doc) => ({ ...doc.data(), id: doc.id }) as Transaction);
      const proposed = {
        id: invoiceRef.id, type: 'sale_invoice', partyId: input.partyId,
        number: input.number, date: input.date, grandTotal, ...payment,
      } as Transaction;
      const ledger = buildPartyLedger({ ...party, id: input.partyId }, [...current, proposed]);
      if (-moneyPaise(ledger.balance) > moneyPaise(party.creditLimit)) {
        throw new SaleError(409, 'This invoice would exceed the customer credit limit.');
      }
    }

    const units = new Map<string, number>();
    for (const line of input.items) units.set(line.itemId, (units.get(line.itemId) ?? 0) + quantityUnits(line.quantity));
    if (previous && !previous.stockPosting) {
      const original = new Map<string, number>();
      for (const line of previous.items ?? []) original.set(line.itemId, (original.get(line.itemId) ?? 0) + Math.round(line.quantity * 1_000_000));
      if (original.size !== units.size || [...original].some(([id, quantity]) => units.get(id) !== quantity)) {
        throw new SaleError(409, 'Stock quantities on older invoices cannot be changed because their original deductions could not be verified.');
      }
    }
    const itemIds = new Set([...units.keys(), ...Object.keys(previous?.stockPosting ?? {})]);
    const itemDocs = await tx.getAll(...[...itemIds].map((id) => business.collection('items').doc(id)));
    const items = new Map(itemDocs.flatMap((item) => item.exists ? [[item.id, { ...item.data(), id: item.id } as Item]] : []));
    const godowns = previous && !previous.stockPosting ? [] : await activeGodowns(tx, business, [
      ...[...items.values()].flatMap(item => (item.stockByGodown ?? []).map(entry => entry.godownId)),
      ...Object.values(previous?.stockPosting ?? {}).flatMap(rows => rows.map(entry => entry.godownId)),
    ]);
    await reserveNumber(tx, business, invoiceRef.id, input, false, previous);
    const invoiceItems = input.items.map((line, index) => {
      const item = items.get(line.itemId);
      const oldLine = previous?.items.find(({ itemId }) => itemId === line.itemId);
      if (!item && (previous?.stockPosting || !oldLine)) throw new SaleError(400, `Line ${index + 1}. This inventory item is unavailable.`);
      if (item?.type === 'product' && item.batchExpiry && input.date > item.batchExpiry) {
        throw new SaleError(409, `Line ${index + 1}. Batch ${item.batchNumber} expired on ${item.batchExpiry}.`);
      }
      const { net, tax } = lineAmounts[index];
      const unit = oldLine?.unit || item?.unit;
      return {
        ...line, name: oldLine?.name ?? (item ? itemDisplayName(item) : 'Item'), purchasePrice: oldLine?.purchasePrice ?? item?.purchasePrice ?? 0,
        ...(unit ? { unit } : {}),
        netAmount: net / 100, taxAmount: tax / 100, totalAmount: (net + tax) / 100,
      };
    });

    const allocations = new Map<string, Allocation[]>();
    if (!previous || previous.stockPosting) {
      let movementIndex = 0;
      for (const doc of itemDocs) {
        const item = items.get(doc.id);
        if (!item) throw new SaleError(409, 'An item with posted stock is unavailable.');
        const posting = previous?.stockPosting;
        const posted = posting && Object.hasOwn(posting, doc.id) ? posting[doc.id] : [];
        const target = item.type === 'product' || posted.length > 0 ? units.get(doc.id) ?? 0 : 0;
        const plan = (() => {
          try {
            return planSaleStock(item, posted, target, godowns);
          } catch (error) {
            throw new SaleError(409, (error as Error).message);
          }
        })();
        if (plan.allocations.length) allocations.set(doc.id, plan.allocations);
        if (!plan.moves.length) continue;
        tx.update(doc.ref, {
          currentStock: plan.item.currentStock, stockByGodown: plan.item.stockByGodown,
          stockRevision: (item.stockRevision ?? 0) + 1,
        });
        for (const move of plan.moves) {
          tx.create(business.collection('stock_adjustments').doc(`${input.requestId}-${movementIndex++}`), {
            ...move, itemId: doc.id, itemName: itemDisplayName(item), date, reason: 'Sale Invoice',
            notes: `${input.invoiceId ? 'Edited' : 'Posted'} invoice ${input.number}`, invoiceId: invoiceRef.id,
          });
        }
      }
    }

    const invoice: SaleInvoice = {
      ...previous, type: 'sale_invoice', number: input.number, date: new Date(input.date).toISOString(),
      ...(input.dueDate ? { dueDate: new Date(input.dueDate).toISOString() } : {}),
      partyId: input.partyId, partyName: party?.name || input.customerName || 'Walk-in Customer',
      customerPhone: party ? '' : input.customerPhone ?? '', customerAddress: party ? '' : input.customerAddress ?? '',
      items: invoiceItems, subTotal, discountTotal, taxAmountTotal, grandTotal, ...payment,
      lastModifiedAt: date, saleRevision: (previous?.saleRevision ?? 0) + 1,
      ...(quotation ? { sourceQuotationId: quotation.id } : {}),
      ...(recurrence?.scheduleId ? { recurringScheduleId: recurrence.scheduleId, recurringPeriod: input.date } : {}),
      ...(!previous || previous.stockPosting ? { stockPosting: Object.fromEntries(allocations) } : {}),
    };
    if (!input.dueDate) delete invoice.dueDate;
    tx.set(invoiceRef, invoice);
    logChange(tx, business, { actor: uid, reference: invoiceRef.id, label: invoice.number,
      action: recurrence?.correction ? 'Restored sale' : previous ? 'Edited sale' : 'Posted sale',
      before: previous ? version(previous, true) : null, after: version(invoice, true),
      ...(previous && !invoice.amountPaid ? { recovery: 'restore edit' as const } : {}), ...recurrence?.correction });
    writeBusinessAudit(tx, business, { actor: uid, action: previous ? 'Update sales invoice' : 'Post sales invoice',
      reference: invoiceRef.id, outcome: 'accepted', detail: invoice.number });
    writeSalesIndex(tx, business, [{ row: { ...invoice, id: invoiceRef.id }, previous: index.data() as Amounts | undefined }]);
    if (quotation) {
      const updates = { quotationStatus: 'converted' as const, convertedInvoiceId: invoiceRef.id, lastModifiedAt: date };
      quotation = { ...quotation, ...updates };
      tx.update(invoices.doc(quotation.id), updates);
    }
    const paymentRef = invoices.doc(`pay-${input.requestId}`);
    const initialPayment = payment.amountPaid > 0 ? invoicePaymentEntry(
      invoice, invoiceRef.id, paymentRef.id, payment.amountPaid, previous ? date : invoice.date, 'at_invoice', uid,
    ) : null;
    if (initialPayment) tx.create(paymentRef, initialPayment);
    tx.create(receipt, { signature, invoiceId: invoiceRef.id, date, ...(initialPayment ? { paymentId: paymentRef.id } : {}) });
    return {
      invoice: { ...invoice, id: invoiceRef.id },
      ...(initialPayment ? { payment: { ...initialPayment, id: paymentRef.id } } : {}),
      ...(quotation ? { quotation } : {}),
    };
  };
  if (recurrence) return write(recurrence.tx);
  const keys = ['sale:' + request.requestId, 'document:' + request.requestId];
  if ('action' in request) keys.push('document:' + request.quotationId);
  else {
    if (request.invoiceId) keys.push('document:' + request.invoiceId);
    keys.push('number:' + numberIdentity(request, false).key);
    for (const line of request.items) keys.push('stock:' + line.itemId);
  }
  return runPosting(db, write, { workspace: business.id, keys });
}
