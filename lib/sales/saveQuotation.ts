import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { Item, Transaction } from '@/types';
import { itemDisplayName } from '@/lib/inventory/catalog';
import { invoiceLine, invoiceTotals, type QuotationRequest } from '@/lib/sales/invoice';
import { requireSalesEdit, SaleError } from '@/lib/sales/server';

export async function saveQuotation(db: Firestore, uid: string, input: Exclude<QuotationRequest, { action: 'convert' }>) {
  const business = db.collection('businesses').doc(input.businessId);
  const quotes = business.collection('transactions');
  const now = new Date().toISOString();

  return db.runTransaction(async (tx): Promise<Transaction> => {
    await requireSalesEdit(tx, business, uid);
    const ref = quotes.doc(input.action === 'accept' ? input.quotationId : `quote-${input.requestId}`);
    const snapshot = await tx.get(ref);
    const previous = snapshot.data() as Omit<Transaction, 'id'> | undefined;

    if (input.action === 'accept') {
      if (previous?.type !== 'estimate' || !previous.quotationStatus) throw new SaleError(404, 'Quotation not found.');
      if (previous.quotationStatus !== 'draft') return { ...previous, id: ref.id };
      const updates = { quotationStatus: 'accepted' as const, lastModifiedAt: now };
      tx.update(ref, updates);
      return { ...previous, ...updates, id: ref.id };
    }

    const receipt = business.collection('_saleRequests').doc(ref.id);
    const signature = createHash('sha256').update(JSON.stringify({ uid, ...input })).digest('hex');
    if (previous) {
      if (previous.type !== 'estimate' || (await tx.get(receipt)).get('signature') !== signature) {
        throw new SaleError(409, 'This quotation request was already used.');
      }
      return { ...previous, id: ref.id };
    }

    const party = input.partyId === 'walk-in' ? null : await tx.get(business.collection('parties').doc(input.partyId));
    if (party && party.get('type') !== 'customer') throw new SaleError(400, 'Choose an existing customer.');
    const refs = [...new Set(input.items.map(({ itemId }) => itemId))].map(itemId => business.collection('items').doc(itemId));
    const documents = new Map((await tx.getAll(...refs)).map(doc => [doc.id, doc]));
    let items, totals;
    try {
      const amounts = input.items.map(invoiceLine);
      totals = invoiceTotals(amounts);
      items = input.items.map((line, index) => {
        const item = documents.get(line.itemId);
        if (!item?.exists) throw new Error(`Line ${index + 1}. This inventory item is unavailable.`);
        const { net, tax } = amounts[index];
        const catalog = item.data() as Item;
        return { ...line, name: itemDisplayName(catalog) || 'Item', ...(catalog.unit ? { unit: catalog.unit } : {}),
          netAmount: net / 100, taxAmount: tax / 100, totalAmount: (net + tax) / 100 };
      });
    } catch (error) {
      throw new SaleError(400, (error as Error).message);
    }
    const { subTotal, discountTotal, taxAmountTotal, grandTotal } = totals;
    const quotation: Omit<Transaction, 'id'> = {
      type: 'estimate', status: 'draft', quotationStatus: 'draft', amountPaid: 0,
      number: input.number, date: new Date(input.date).toISOString(), lastModifiedAt: now,
      partyId: input.partyId, partyName: party?.get('name') || input.customerName || 'Walk-in Customer',
      customerPhone: party ? '' : input.customerPhone ?? '', customerAddress: party ? '' : input.customerAddress ?? '',
      items, subTotal, discountTotal, taxAmountTotal, grandTotal,
    };
    tx.create(ref, quotation);
    tx.create(receipt, { signature, quotationId: ref.id, date: now });
    return { ...quotation, id: ref.id };
  });
}
