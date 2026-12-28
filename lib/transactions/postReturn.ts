import { runPosting } from '@/lib/transactions/runPosting';
import { logChange, requireOpen, version } from '@/lib/finance/history';
import { purchaseIndexRef, writePurchases, type PurchaseAmounts } from '@/lib/purchases/purchaseIndex';
import { createHash } from 'node:crypto';
import { writeBusinessAudit } from '@/lib/approvals/audit';
import { salesIndexRef, writeSalesIndex, type Amounts } from '@/lib/sales/salesIndex';
import type { Firestore } from 'firebase-admin/firestore';
import type { Item, Transaction } from '@/types';
import { planInventoryOperation } from '@/lib/inventory/stock';
import { isPostedTransaction, moneyPaise } from '@/lib/parties/ledger';
import { recordedInvoiceAmounts } from '@/lib/sales/payment';
import { requireLedgerEdit, SaleError } from '@/lib/sales/server';
import { activeGodowns, planSaleStock, type Allocation } from '@/lib/sales/stock';
import { calculateReturn, returnCalendarDay, type ReturnRequest } from '@/lib/transactions/returns';

type Source = Transaction & { stockPosting?: Record<string, Allocation[] | number> };

function unitsByItem(source: Transaction, returnedUnits: number[]) {
  const totals = new Map<string, number>();
  source.items.forEach(({ itemId }, index) => {
    if (itemId && itemId !== 'walk-in' && returnedUnits[index] > 0) {
      totals.set(itemId, (totals.get(itemId) ?? 0) + returnedUnits[index]);
    }
  });
  return totals;
}

function remainingAllocations(posting: Allocation[], priorUnits: number) {
  const pending: Allocation[] = [];
  for (const entry of [...posting].reverse()) {
    const used = Math.min(entry.quantity, priorUnits);
    priorUnits -= used;
    if (entry.quantity > used) pending.unshift({ godownId: entry.godownId, quantity: entry.quantity - used });
  }
  if (priorUnits) throw new Error('Original stock allocations are incomplete.');
  return pending;
}

export async function postReturn(db: Firestore, uid: string, input: ReturnRequest) {
  const business = db.collection('businesses').doc(input.businessId);
  const transactions = business.collection('transactions');
  const sourceRef = transactions.doc(input.sourceId);
  const noteRef = transactions.doc(`return-${input.requestId}`);
  const receipt = business.collection('_returnRequests').doc(input.requestId);
  const signature = createHash('sha256').update(JSON.stringify({ uid, ...input })).digest('hex');
  const sales = input.side === 'sales';
  const now = new Date().toISOString();
  const today = returnCalendarDay();

  return runPosting(db, async (tx) => {
    await requireLedgerEdit(tx, business, uid, input.side);
    const [original, replay, index] = await tx.getAll(sourceRef, receipt, (sales ? salesIndexRef : purchaseIndexRef)(business, sourceRef.id));
    const source = { ...original.data(), id: original.id } as Source;
    if (source.type !== (sales ? 'sale_invoice' : 'purchase_invoice')) throw new SaleError(404, 'Original invoice or bill not found.');
    if (replay.exists) {
      if (replay.get('signature') !== signature) throw new SaleError(409, 'This return request was already used.');
      const previous = await tx.get(noteRef);
      if (!previous.exists) throw new SaleError(409, 'The posted return note is unavailable.');
      return { invoice: source, note: { ...previous.data(), id: previous.id } as Transaction };
    }
    await requireOpen(tx, business, input.date);
    if (!isPostedTransaction(source)) throw new SaleError(409, 'Returns require a posted invoice or bill.');
    const currentRevision = (sales ? source.saleRevision : source.purchaseRevision) ?? 0;
    if (input.revision !== undefined && input.revision !== currentRevision) {
      throw new SaleError(409, 'The document changed. Reload and verify prior returns before trying again.');
    }
    if (input.date < source.date.slice(0, 10) || input.date > today) {
      throw new SaleError(400, 'Use a return date between the original document date and today.');
    }

    let amounts, returnedTotal;
    try {
      amounts = calculateReturn(source, input.lines);
      const { total, paid } = recordedInvoiceAmounts(source);
      const credited = moneyPaise(source.returnedTotal) + moneyPaise(amounts.grandTotal);
      if (credited > total) throw new Error('The cumulative return exceeds the original total.');
      if (source.partyId === 'walk-in' && credited > Math.max(0, total - paid)) {
        throw new Error('A credit above the unpaid balance requires a named customer or supplier account.');
      }
      returnedTotal = credited / 100;
    } catch (error) {
      throw new SaleError(409, (error as Error).message);
    }
    const priorStock = unitsByItem(source, source.returnedUnits ?? []);
    const cumulativeStock = unitsByItem(source, amounts.returnedUnits);
    const stockLines = amounts.items.filter(({ itemId }) => itemId && itemId !== 'walk-in');
    if (stockLines.length && !source.stockPosting) {
      throw new SaleError(409, 'Stock history is unavailable for this older document. Its tracked items cannot be returned automatically.');
    }
    const itemIds = [...new Set(stockLines.map(({ itemId }) => itemId))].filter(id => Object.hasOwn(source.stockPosting ?? {}, id));
    const itemDocs = itemIds.length ? await tx.getAll(...itemIds.map(id => business.collection('items').doc(id))) : [];
    const godowns = sales ? await activeGodowns(tx, business, itemIds.flatMap(id => {
      const posting = source.stockPosting?.[id];
      return Array.isArray(posting) ? posting.map(entry => entry.godownId) : [];
    })) : [];
    const reason = sales ? 'Sales Return' : 'Purchase Return';
    let movement = 0;

    for (const doc of itemDocs) {
      const item = { ...doc.data(), id: doc.id } as Item;
      if (!doc.exists || item.type !== 'product') throw new SaleError(409, 'A product from the original document is unavailable.');
      const posting = source.stockPosting?.[doc.id];
      const prior = priorStock.get(doc.id) ?? 0;
      const cumulative = cumulativeStock.get(doc.id) ?? 0;
      const units = cumulative - prior;
      try {
        const plan = (() => {
          if (sales && Array.isArray(posting)) {
            const remaining = remainingAllocations(posting, prior);
            const available = remaining.reduce((sum, line) => sum + line.quantity, 0);
            if (units > available) throw new Error('Original stock allocations are incomplete.');
            const restored = planSaleStock(item, remaining, available - units, godowns);
            return { currentStock: restored.item.currentStock, stockByGodown: restored.item.stockByGodown, adjustments: restored.moves };
          }
          if (sales || typeof posting !== 'number' || cumulative > posting) throw new Error('Original stock receipts are incomplete.');
          return planInventoryOperation(item, { kind: 'adjust', itemId: item.id, reason,
            change: { godownId: '', type: 'reduce', quantity: units / 1_000_000 } });
        })();
        tx.update(doc.ref, { currentStock: plan.currentStock, stockByGodown: plan.stockByGodown, stockRevision: (item.stockRevision ?? 0) + 1 });
        for (const change of plan.adjustments) {
          tx.create(business.collection('stock_adjustments').doc(`${noteRef.id}-${movement++}`), {
            ...change, itemId: doc.id, itemName: item.name, date: now, reason, invoiceId: source.id, returnNoteId: noteRef.id,
          });
        }
      } catch (error) {
        throw new SaleError(409, `${item.name}. ${(error as Error).message}`);
      }
    }

    const { returnedUnits, ...totals } = amounts;
    const suffix = BigInt(`0x${input.requestId.replaceAll('-', '')}`).toString(36).slice(-13).toUpperCase();
    const note: Omit<Transaction, 'id'> = {
      ...totals, type: sales ? 'sales_credit_note' : 'purchase_debit_note', status: 'posted',
      number: `${sales ? 'CN' : 'DN'}-${suffix}`, date: new Date(input.date).toISOString(),
      amountPaid: 0, partyId: source.partyId, partyName: source.partyName, recordedBy: uid,
      returnOfId: source.id, ...(input.reason ? { returnReason: input.reason } : {}),
    };
    const revision = sales ? { saleRevision: (source.saleRevision ?? 0) + 1 } : { purchaseRevision: (source.purchaseRevision ?? 0) + 1 };
    const updates = { ...revision, returnedUnits, returnedTotal, lastModifiedAt: now };
    tx.create(noteRef, note);
    if (sales) writeSalesIndex(tx, business, [
      { row: { ...source, ...updates }, previous: index.data() as Amounts | undefined },
      { row: { ...note, id: noteRef.id } },
    ]);
    else writePurchases(tx, business, [
      { row: { ...source, ...updates }, previous: index.data() as PurchaseAmounts | undefined },
      { row: { ...note, id: noteRef.id } },
    ]);
    tx.create(receipt, { signature, noteId: noteRef.id, date: now });
    tx.update(sourceRef, updates);
    logChange(tx, business, { actor: uid, action: sales ? 'Sales return' : 'Purchase return', reference: source.id,
      related: noteRef.id, label: note.number, before: version(source), after: version({ ...source, ...updates }) });
    writeBusinessAudit(tx, business, { actor: uid, action: sales ? 'Post sales return' : 'Post purchase return',
      reference: sourceRef.id, outcome: 'accepted', detail: noteRef.id });
    return { invoice: { ...source, ...updates }, note: { ...note, id: noteRef.id } };
  }, { workspace: business.id, keys: ['document:' + sourceRef.id, 'return:' + input.requestId] });
}
