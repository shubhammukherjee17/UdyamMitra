import { runPosting } from '@/lib/transactions/runPosting';
import { logChange, requireOpen } from '@/lib/finance/history';
import { createHash } from 'node:crypto';
import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';
import type { Expense, Item } from '@/types';
import { planInventoryOperation } from '@/lib/inventory/stock';
import { itemDisplayName } from '@/lib/inventory/catalog';
import { moneyPaise } from '@/lib/parties/ledger';
import { quantityUnits } from '@/lib/sales/invoice';
import { requireLedgerEdit, SaleError } from '@/lib/sales/server';
import { isInventoryLossCategory, type ExpenseRequest } from '@/lib/expenses/request';
import { requireDirectPosting, writeBusinessAudit } from '@/lib/approvals/audit';

type Movement = { itemId: string; godownId: string | null; quantity: number; type: 'add' | 'reduce'; expenseId: string };

function moveStock(item: Item, movement: Movement) {
  try {
    const change = { ...movement, godownId: movement.godownId ?? '' };
    const { currentStock, stockByGodown, adjustments } = planInventoryOperation(item, {
      kind: 'adjust', itemId: item.id, change, reason: 'Inventory Loss',
    });
    if (!adjustments.length) throw new Error('This quantity cannot be represented in the current stock balance.');
    return { ...item, currentStock, stockByGodown, stockRevision: (item.stockRevision ?? 0) + 1 };
  } catch (error) {
    throw new SaleError(409, `${item.name}. ${(error as Error).message}`);
  }
}

function writeStock(tx: Transaction, business: DocumentReference, item: Item) {
  const { currentStock, stockByGodown, stockRevision } = item;
  tx.update(business.collection('items').doc(item.id), { currentStock, stockByGodown, stockRevision });
}

async function readLocations(tx: Transaction, business: DocumentReference, locations: (string | null)[]) {
  const ids = [...new Set(locations.filter((id): id is string => Boolean(id)))];
  if (ids.length && (await tx.getAll(...ids.map(id => business.collection('godowns').doc(id)))).some(doc => !doc.exists)) {
    throw new SaleError(409, 'A godown for this inventory loss is no longer available.');
  }
}

async function recordExpense(db: Firestore, business: DocumentReference, uid: string, input: Extract<ExpenseRequest, { action: 'record' }>,
  operation?: { tx: Transaction; scheduleId?: string; approvedBy?: string }) {
  const { requestId, loss } = input;
  const ref = business.collection('expenses').doc(requestId);
  const receipt = business.collection('_expenseRequests').doc(requestId);
  const signature = createHash('sha256').update(JSON.stringify({ uid, ...input })).digest('hex');
  const createdAt = Date.now();
  const write = async (tx: Transaction) => {
    await requireLedgerEdit(tx, business, uid, 'expenses');
    if (loss) await requireLedgerEdit(tx, business, uid, 'inventory');
    const [previous, stored] = await tx.getAll(receipt, ref);
    if (previous.exists) {
      if (previous.get('signature') !== signature) throw new SaleError(409, 'This expense request was already used.');
      if (!stored.exists) throw new SaleError(409, 'This expense was already removed.');
      return { expense: { ...stored.data(), id: ref.id } as Expense };
    }
    if (stored.exists) throw new SaleError(409, 'This expense request was already used.');
    await requireOpen(tx, business, input.date);
    if (!operation) await requireDirectPosting(tx, business, uid, requestId);

    const category = (await tx.get(business.collection('expenseCategories').doc(input.categoryId))).data();
    if (typeof category?.name !== 'string' || isInventoryLossCategory(category.name) !== Boolean(loss)) {
      throw new SaleError(400, 'Choose a valid category for this expense.');
    }
    const expense = {
      date: new Date(input.date).toISOString(), categoryId: input.categoryId, categoryName: category.name,
      notes: input.notes, createdAt, isInventoryLoss: Boolean(loss),
    };
    let details: Pick<Expense, 'amount' | 'paymentMethod' | 'lostItemId' | 'lostItemName' | 'lostQuantity' | 'lostGodownId'>;
    if (loss) {
      try {
        quantityUnits(loss.quantity);
      } catch (error) {
        throw new SaleError(400, (error as Error).message);
      }
      const snapshot = await tx.get(business.collection('items').doc(loss.itemId));
      const item = { ...snapshot.data(), id: snapshot.id } as Item;
      if (item.type !== 'product' || !Number.isFinite(item.purchasePrice) || item.purchasePrice < 0) {
        throw new SaleError(409, 'Choose an available product with a valid purchase price.');
      }
      const cost = loss.quantity * item.purchasePrice;
      if (!Number.isFinite(cost) || cost > 1_000_000_000) throw new SaleError(400, 'The inventory loss value is too large.');
      const movement = { ...loss, godownId: loss.godownId || null, type: 'reduce' as const, expenseId: ref.id };
      await readLocations(tx, business, [movement.godownId]);
      writeStock(tx, business, moveStock(item, movement));
      tx.create(business.collection('stock_adjustments').doc(`expense-${ref.id}-loss`), {
        ...movement, itemName: itemDisplayName(item), date: new Date(createdAt).toISOString(), reason: 'Inventory Loss', notes: input.notes,
      });
      details = {
        amount: moneyPaise(cost) / 100, paymentMethod: 'inventory_loss',
        lostItemId: item.id, lostItemName: itemDisplayName(item), lostQuantity: loss.quantity, lostGodownId: movement.godownId,
      };
    } else {
      if (input.amount === undefined || !input.paymentMethod) throw new SaleError(400, 'Enter an amount and payment method.');
      details = { amount: input.amount, paymentMethod: input.paymentMethod };
    }
    const saved = { ...expense, ...details, ...(operation?.scheduleId ? { recurringScheduleId: operation.scheduleId, recurringPeriod: input.date } : {}) };
    tx.create(ref, saved);
    logChange(tx, business, { actor: operation?.approvedBy ?? uid, action: 'Posted expense', reference: ref.id,
      label: category.name, before: null, after: saved });
    tx.create(receipt, { signature });
    writeBusinessAudit(tx, business, { actor: operation?.approvedBy ?? uid, action: 'Recorded expense',
      reference: ref.id, outcome: 'accepted', detail: category.name });
    return { expense: { ...saved, id: ref.id } };
  };
  return operation ? write(operation.tx) : runPosting(db, write);
}

async function removeExpenses(db: Firestore, business: DocumentReference, uid: string, expenseIds: string[]) {
  const ids = [...new Set(expenseIds)];
  const now = new Date().toISOString();
  const expenses = business.collection('expenses');
  const adjustments = business.collection('stock_adjustments');
  return runPosting(db, async tx => {
    await requireLedgerEdit(tx, business, uid, 'expenses');
    const stored = (await tx.getAll(...ids.map(id => expenses.doc(id)))).filter(doc => doc.exists);
    if (stored.length) await requireOpen(tx, business, ...stored.map(doc => doc.get('date')));
    if (stored.some(doc => doc.get('receiptAttachment'))) {
      throw new SaleError(409, 'Remove the receipt attachment before deleting its expense.');
    }
    const bankEligible = stored.filter(doc => ['bank', 'upi', 'card'].includes(doc.get('paymentMethod')));
    if (bankEligible.length && (await tx.getAll(...bankEligible.map(doc =>
      business.collection('_bankMatches').doc(`expense-${doc.id}`)))).some(doc => doc.exists)) {
      throw new SaleError(409, 'Remove the bank statement match before deleting a reconciled expense.');
    }
    const losses = stored.filter(doc => doc.get('isInventoryLoss') === true);
    if (losses.length) await requireLedgerEdit(tx, business, uid, 'inventory');
    const movements = losses.length ? await tx.getAll(...losses.map(doc => adjustments.doc(`expense-${doc.id}-loss`))) : [];
    const restorations = movements.map((doc, index) => {
      const original = doc.data() as Movement | undefined;
      const expense = losses[index].data() as Expense;
      if (!original || original.expenseId !== losses[index].id || original.type !== 'reduce' ||
        original.itemId !== expense.lostItemId || original.godownId !== expense.lostGodownId ||
        original.quantity !== expense.lostQuantity) {
        throw new SaleError(409, 'An inventory loss has no verified stock movement. Review its stock before removing it.');
      }
      return { ...original, type: 'add' as const };
    });
    const itemIds = [...new Set(restorations.map(move => move.itemId))];
    if (2 * stored.length + restorations.length + itemIds.length + Number(stored.length > 0) > 500) {
      throw new SaleError(400, 'Too many expenses to remove in one transaction. Remove a smaller group or individual expenses.');
    }
    const itemDocs = itemIds.length ? await tx.getAll(...itemIds.map(id => business.collection('items').doc(id))) : [];
    const items = new Map(itemDocs.map(doc => [doc.id, { ...doc.data(), id: doc.id } as Item]));
    await readLocations(tx, business, restorations.map(move => move.godownId));
    for (const movement of restorations) {
      const item = items.get(movement.itemId);
      if (item?.type !== 'product') throw new SaleError(409, 'A product for this inventory loss is no longer available.');
      items.set(item.id, moveStock(item, movement));
      tx.create(adjustments.doc(`expense-${movement.expenseId}-restore`), {
        ...movement, itemName: itemDisplayName(item), date: now, reason: 'Inventory Loss Reversal', notes: '',
      });
    }
    for (const item of items.values()) writeStock(tx, business, item);
    for (const doc of stored) {
      logChange(tx, business, { actor: uid, action: 'Removed expense', reference: doc.id, label: doc.get('categoryName') || doc.id,
        before: doc.data()!, after: null, ...(!doc.get('isInventoryLoss') && !doc.get('recurringScheduleId')
          ? { recovery: 'recover expense' as const } : {}) });
      tx.delete(doc.ref);
    }
    if (stored.length) writeBusinessAudit(tx, business, { actor: uid, action: 'Removed expenses',
      reference: stored.length === 1 ? stored[0].id : '', outcome: 'accepted', detail: `${stored.length} removed` });
    return { removedIds: ids };
  });
}

export function postExpense(db: Firestore, uid: string, input: ExpenseRequest) {
  const business = db.collection('businesses').doc(input.businessId);
  return input.action === 'record'
    ? recordExpense(db, business, uid, input)
    : removeExpenses(db, business, uid, input.expenseIds);
}

export function recordScheduledExpense(db: Firestore, uid: string, input: Extract<ExpenseRequest, { action: 'record' }>, tx: Transaction, scheduleId: string) {
  return recordExpense(db, db.collection('businesses').doc(input.businessId), uid, input, { tx, scheduleId });
}

export function recordApprovedExpense(db: Firestore, uid: string, input: Extract<ExpenseRequest, { action: 'record' }>, tx: Transaction, approvedBy: string) {
  return recordExpense(db, db.collection('businesses').doc(input.businessId), uid, input, { tx, approvedBy });
}
