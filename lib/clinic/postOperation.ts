import { runPosting } from '@/lib/transactions/runPosting';
import { createHash } from 'node:crypto';
import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';
import { asRecord, clinicActor, clinicRecord, requireClinicEditor } from '@/lib/clinic/server';
import { clinicPurchaseAmounts, type ClinicOperationRequest, type ClinicOperationResult } from '@/lib/clinic/operations';
import { invoicePayment, quantityUnits } from '@/lib/sales/invoice';
import { SaleError } from '@/lib/sales/server';
import type { ClinicAuditLog, ClinicExpense, ClinicInventoryItem, ClinicPurchaseBill, ClinicStockAdjustment, ClinicSupplier } from '@/types/clinic';

function validateAmount<T>(calculate: () => T): T {
  try {
    return calculate();
  } catch (error) {
    throw new SaleError(400, (error as Error).message);
  }
}

function nextStock(stock: number, delta: number, name: string) {
  const units = Math.round(stock * 1_000_000) + delta;
  if (!Number.isSafeInteger(units) || units < 0) {
    throw new SaleError(409, `Cannot apply that quantity to ${name}. Available stock is ${stock}.`);
  }
  return units / 1_000_000;
}

function addMoney(balance: number | undefined, amount: number) {
  const cents = Math.round((balance ?? 0) * 100) + Math.round(amount * 100);
  if (!Number.isSafeInteger(cents)) throw new SaleError(409, 'The saved supplier balance is invalid or too large.');
  return cents / 100;
}

type OperationKeys = { inventory: string[]; movements: string[]; supplier?: string };

async function readSavedOperation(tx: Transaction, business: DocumentReference, operation: ClinicOperationRequest['operation'], id: string, keys: OperationKeys): Promise<ClinicOperationResult> {
  const recordCollection = { purchase: 'clinic_purchases', expense: 'clinic_expenses', adjustment: 'clinic_stock_adjustments' }[operation];
  const [auditDoc, recordDoc, inventory, movements, supplier] = await Promise.all([
    tx.get(business.collection('clinic_audits').doc(id)),
    tx.get(business.collection(recordCollection).doc(id)),
    Promise.all(keys.inventory.map(key => tx.get(business.collection('clinic_inventory').doc(key)))),
    Promise.all(keys.movements.map(key => tx.get(business.collection('clinic_stock_adjustments').doc(key)))),
    keys.supplier ? tx.get(business.collection('clinic_suppliers').doc(keys.supplier)) : undefined,
  ]);
  const audit = asRecord<ClinicAuditLog>(auditDoc);
  if (!audit || !recordDoc.exists) throw new SaleError(409, 'The saved clinic record is no longer available.');
  return {
    audit,
    inventory: inventory.flatMap(doc => asRecord<ClinicInventoryItem>(doc) ?? []),
    movements: movements.flatMap(doc => asRecord<ClinicStockAdjustment>(doc) ?? []),
    ...(supplier && { supplier: asRecord<ClinicSupplier>(supplier) }),
    ...(operation === 'purchase' && { purchase: asRecord<ClinicPurchaseBill>(recordDoc) }),
    ...(operation === 'expense' && { expense: asRecord<ClinicExpense>(recordDoc) }),
  };
}

export async function postClinicOperation(db: Firestore, user: { uid: string; name?: unknown }, input: ClinicOperationRequest): Promise<ClinicOperationResult> {
  const { businessId, requestId, operation, data } = input;
  const business = db.collection('businesses').doc(businessId);
  const inventory = business.collection('clinic_inventory');
  const movements = business.collection('clinic_stock_adjustments');
  const receiptRef = business.collection('_clinicOperationRequests').doc(requestId);
  const id = `${operation}-${requestId}`;
  const timestamp = new Date().toISOString();
  const actorName = clinicActor(user);
  const signature = createHash('sha256').update(JSON.stringify({ uid: user.uid, ...input })).digest('hex');

  return runPosting(db, async tx => {
    const actorRole = await requireClinicEditor(tx, business, user.uid);
    const existing = await tx.get(receiptRef);
    if (existing.exists) {
      if (existing.get('signature') !== signature) throw new SaleError(409, 'This request was already saved with different details.');
      return readSavedOperation(tx, business, operation, id, existing.get('keys'));
    }

    function finish(action: ClinicAuditLog['action'], resource: ClinicAuditLog['resource'], details: string, keys: OperationKeys) {
      const audit: ClinicAuditLog = { id, timestamp, actorName, actorUid: user.uid, actorRole, action, resource, details };
      tx.create(business.collection('clinic_audits').doc(id), audit);
      tx.create(receiptRef, { signature, keys });
      return audit;
    }

    if (operation === 'expense') {
      validateAmount(() => invoicePayment(data.amount, Number.MAX_SAFE_INTEGER));
      const expense: ClinicExpense = { ...data, id, date: new Date(data.date).toISOString(), createdAt: timestamp };
      tx.create(business.collection('clinic_expenses').doc(id), expense);
      const audit = finish('recorded_expense', 'Expenses', `Recorded ₹${expense.amount.toFixed(2)} for ${expense.category}.`, { inventory: [], movements: [] });
      return { expense, audit, inventory: [], movements: [] };
    }

    if (operation === 'adjustment') {
      const units = validateAmount(() => quantityUnits(data.quantity));
      const doc = await clinicRecord(tx, inventory, data.itemId, 'The pharmacy item');
      const item = asRecord<ClinicInventoryItem>(doc)!;
      const updated = { ...item, currentStock: nextStock(item.currentStock, data.type === 'add' ? units : -units, item.name) };
      const movement: ClinicStockAdjustment = {
        ...data, id, date: timestamp, itemName: item.name, recordedBy: actorName,
        ...(item.batchNumber && { batchNumber: item.batchNumber }),
      };
      tx.update(doc.ref, { currentStock: updated.currentStock });
      tx.create(movements.doc(id), movement);
      const audit = finish('adjusted_stock', 'Inventory', `${data.type === 'add' ? 'Added' : 'Reduced'} ${data.quantity} of ${item.name}. Reason: ${data.reason}.`, {
        inventory: [doc.id], movements: [id],
      });
      return { inventory: [updated], movements: [movement], audit };
    }

    const totals = validateAmount(() => clinicPurchaseAmounts(data.items));
    const { amountPaid } = validateAmount(() => invoicePayment(data.amountPaid === 'full' ? totals.grandTotal : data.amountPaid, totals.totalCents));
    const balanceDue = (totals.totalCents - Math.round(amountPaid * 100)) / 100;
    const supplierCollection = business.collection('clinic_suppliers');
    const purchases = business.collection('clinic_purchases');
    const selectedIds = new Set(data.items.flatMap(line => line.itemId ? [line.itemId] : []));
    const invoiceDate = new Date(data.invoiceDate).toISOString();
    const invoiceKey = createHash('sha256')
      .update(JSON.stringify([data.supplierId, data.invoiceNumber.toLowerCase(), data.invoiceDate])).digest('hex');
    const invoiceRef = business.collection('_clinicPurchaseNumbers').doc(invoiceKey);
    const [supplierDoc, duplicate, legacy, stockDocs] = await Promise.all([
      clinicRecord(tx, supplierCollection, data.supplierId, 'The supplier'),
      tx.get(invoiceRef),
      tx.get(purchases.where('supplierId', '==', data.supplierId).where('invoiceNumber', '==', data.invoiceNumber)
        .where('invoiceDate', '==', invoiceDate).limit(1)),
      Promise.all([...selectedIds].map(key => clinicRecord(tx, inventory, key, 'A pharmacy item'))),
    ]);
    if (duplicate.exists || !legacy.empty) throw new SaleError(409, 'This supplier invoice number is already recorded for that date.');
    const original = asRecord<ClinicSupplier>(supplierDoc)!;
    const supplier: ClinicSupplier = {
      ...original, outstandingBalance: addMoney(original.outstandingBalance, balanceDue),
      totalPurchases: addMoney(original.totalPurchases, totals.grandTotal),
    };
    const existingStock = new Map(stockDocs.map(doc => [asRecord<ClinicInventoryItem>(doc)!.id, doc]));
    const updates = new Map<string, { ref: DocumentReference; item: ClinicInventoryItem; created: boolean }>();
    const stockMovements: ClinicStockAdjustment[] = [];
    const items = data.items.map((line, index) => {
      const existingDoc = line.itemId ? existingStock.get(line.itemId) : undefined;
      if (line.itemId && !existingDoc) throw new SaleError(409, 'A pharmacy item changed. Choose it again.');
      const ref = existingDoc?.ref ?? inventory.doc(`med-${requestId}-${index}`);
      const old = updates.get(ref.id)?.item ?? (existingDoc && asRecord<ClinicInventoryItem>(existingDoc));
      if (old && (line.unit !== old.unit || (old.currentStock > 0 && (
        (line.batchNumber && old.batchNumber && line.batchNumber !== old.batchNumber) ||
        (line.expiryDate && old.expiryDate && line.expiryDate !== old.expiryDate)
      )))) throw new SaleError(409, `Choose a new stock entry for a different batch, expiry, or unit of ${old.name}.`);
      const item: ClinicInventoryItem = {
        ...old, id: old?.id ?? ref.id, name: old?.name ?? line.itemName,
        sku: old?.sku ?? `SKU-${requestId.slice(0, 8)}-${index + 1}`,
        category: old?.category ?? line.category, unit: line.unit, taxRate: line.taxRate,
        batchNumber: line.batchNumber || old?.batchNumber || '', expiryDate: line.expiryDate || old?.expiryDate || '',
        purchasePrice: line.unitPrice, sellingPrice: old?.sellingPrice ?? Math.round(line.unitPrice * 1.4),
        reorderLevel: old?.reorderLevel ?? 20,
        currentStock: nextStock(old?.currentStock ?? 0, quantityUnits(line.quantity), old?.name ?? line.itemName),
        supplierId: supplier.id, supplierName: supplier.name, createdAt: old?.createdAt ?? timestamp,
      };
      updates.set(ref.id, { ref, item, created: !existingDoc });
      stockMovements.push({
        id: `${id}-${index}`, date: invoiceDate, itemId: item.id, itemName: item.name,
        batchNumber: item.batchNumber, type: 'add', quantity: line.quantity, reason: 'Purchase',
        notes: data.invoiceNumber, recordedBy: actorName,
      });
      const { tax, net } = totals.lines[index];
      return { ...line, itemId: item.id, itemName: item.name, category: item.category, batchNumber: item.batchNumber,
        expiryDate: item.expiryDate, taxAmount: tax / 100, totalAmount: (net + tax) / 100 };
    });
    const purchase: ClinicPurchaseBill = {
      id, items, supplierId: supplier.id, supplierName: supplier.name,
      ...(supplier.gstin && { supplierGstin: supplier.gstin }),
      invoiceNumber: data.invoiceNumber, invoiceDate,
      subtotal: totals.subTotal, taxTotal: totals.taxAmountTotal, grandTotal: totals.grandTotal,
      amountPaid, balanceDue, status: balanceDue === 0 ? 'paid' : amountPaid > 0 ? 'partially_paid' : 'pending',
      paymentMethod: data.paymentMethod, ...(data.notes && { notes: data.notes }), createdAt: timestamp,
    };
    for (const { ref, item, created } of updates.values()) {
      if (created) tx.create(ref, item);
      else tx.set(ref, item, { merge: true });
    }
    for (const movement of stockMovements) tx.create(movements.doc(movement.id), movement);
    tx.update(supplierDoc.ref, { outstandingBalance: supplier.outstandingBalance, totalPurchases: supplier.totalPurchases });
    tx.create(purchases.doc(id), purchase);
    tx.create(invoiceRef, { purchaseId: id });
    const audit = finish('recorded_purchase', 'Purchases', `Recorded purchase ${data.invoiceNumber} from ${supplier.name} for ₹${purchase.grandTotal.toFixed(2)}.`, {
      inventory: [...updates.keys()], movements: stockMovements.map(movement => movement.id), supplier: supplierDoc.id,
    });
    return { purchase, supplier, audit, inventory: [...updates.values()].map(({ item }) => item), movements: stockMovements };
  });
}
