import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { ClinicAuditLog, ClinicBill, ClinicDoctor, ClinicInventoryItem, ClinicPaymentRecord, ClinicService, ClinicStockAdjustment, Patient } from '@/types/clinic';
import { clinicBillPayment, clinicBillTotals, type ClinicBillRequest, type ClinicBillResult } from '@/lib/clinic/bill';
import { quantityUnits } from '@/lib/sales/invoice';
import { SaleError } from '@/lib/sales/server';
import { asRecord, clinicActor, clinicRecord, requireClinicEditor } from '@/lib/clinic/server';

function balance(previous: number | undefined, increase: number) {
  const cents = Math.round((previous ?? 0) * 100) + Math.round(increase * 100);
  if (!Number.isSafeInteger(cents)) throw new SaleError(409, 'The patient balance is invalid or too large.');
  return cents / 100;
}

export async function postClinicBill(db: Firestore, user: { uid: string; name?: unknown }, input: ClinicBillRequest): Promise<ClinicBillResult> {
  const business = db.collection('businesses').doc(input.businessId);
  const patients = business.collection('clinic_patients');
  const inventory = business.collection('clinic_inventory');
  const billRef = business.collection('clinic_bills').doc(`bill-${input.requestId}`);
  const paymentRef = business.collection('clinic_payments').doc(`pay-${input.requestId}`);
  const auditRef = business.collection('clinic_audits').doc(billRef.id);
  const movements = business.collection('clinic_stock_adjustments');
  const receiptRef = business.collection('_clinicBillRequests').doc(input.requestId);
  const signature = createHash('sha256').update(JSON.stringify({ uid: user.uid, ...input })).digest('hex');
  const timestamp = new Date().toISOString();
  const date = new Date(input.date).toISOString();
  let calculated, settlement;
  try {
    calculated = clinicBillTotals(input.items, input.overallDiscount);
    settlement = clinicBillPayment(input.amountPaid, calculated.totalCents);
  } catch (error) {
    throw new SaleError(400, (error as Error).message);
  }

  const quantities = new Map<string, number>();
  const services = new Set<string>();
  for (const line of input.items) {
    if (line.type === 'service') {
      if (line.itemId) services.add(line.itemId);
      continue;
    }
    if (!line.itemId) throw new SaleError(400, 'Choose a pharmacy inventory item for each medicine or consumable line.');
    quantities.set(line.itemId, (quantities.get(line.itemId) ?? 0) + quantityUnits(line.quantity));
  }

  return db.runTransaction(async tx => {
    const actorRole = await requireClinicEditor(tx, business, user.uid);
    const receipt = await tx.get(receiptRef);

    if (receipt.exists) {
      if (receipt.get('signature') !== signature) throw new SaleError(409, 'This bill request has already been used. Retry with the original details.');
      const location = receipt.data() as { patientKey: string; stockKeys: string[] };
      const [billDoc, patientDoc, paymentDoc, auditDoc, ...records] = await tx.getAll(
        billRef, patients.doc(location.patientKey), paymentRef, auditRef,
        ...location.stockKeys.map(key => inventory.doc(key)),
        ...location.stockKeys.map((_, index) => movements.doc(`${billRef.id}-${index}`)),
      );
      const bill = asRecord<ClinicBill>(billDoc);
      if (!bill) throw new SaleError(409, 'The saved bill is no longer available.');
      return {
        bill, patient: asRecord<Patient>(patientDoc), payment: asRecord<ClinicPaymentRecord>(paymentDoc),
        audit: asRecord<ClinicAuditLog>(auditDoc),
        inventory: records.slice(0, location.stockKeys.length).flatMap(doc => {
          const item = asRecord<ClinicInventoryItem>(doc);
          return item ? [{ id: item.id, currentStock: item.currentStock }] : [];
        }),
        movements: records.slice(location.stockKeys.length).flatMap(doc => {
          const movement = asRecord<ClinicStockAdjustment>(doc);
          return movement ? [movement] : [];
        }),
      };
    }

    const settingsRef = business.collection('clinic_settings').doc('general');
    const settings = await tx.get(settingsRef);
    const doctorDoc = input.doctorId
      ? await clinicRecord(tx, business.collection('clinic_doctors'), input.doctorId, 'The doctor')
      : undefined;
    const existingPatient = 'id' in input.patient
      ? await clinicRecord(tx, patients, input.patient.id, 'The patient')
      : undefined;
    const stockDocs = [];
    for (const id of quantities.keys()) {
      stockDocs.push(await clinicRecord(tx, inventory, id, 'A pharmacy item'));
    }
    const serviceDocs = [];
    for (const id of services) {
      serviceDocs.push(await clinicRecord(tx, business.collection('clinic_services'), id, 'A service'));
    }
    const doctor = doctorDoc && asRecord<ClinicDoctor>(doctorDoc);
    if (doctor?.isActive === false) throw new SaleError(409, 'Choose an active doctor.');
    if (serviceDocs.some(doc => asRecord<ClinicService>(doc)?.isActive === false)) {
      throw new SaleError(409, 'Choose an active clinic service.');
    }
    const newPatientRef = patients.doc(`pat-${input.requestId}`);
    const patientRef = existingPatient?.ref ?? newPatientRef;
    const before = existingPatient ? asRecord<Patient>(existingPatient) : undefined;
    const patientData: Omit<Patient, 'updatedAt'> | undefined = before ?? ('name' in input.patient ? {
      ...input.patient, id: newPatientRef.id, uhid: `UHID-${input.requestId.toUpperCase()}`,
      bloodGroup: 'Unknown' as const, allergies: [], chronicConditions: [], createdAt: timestamp,
    } : undefined);
    if (!patientData) throw new SaleError(409, 'Choose an existing patient or enter their details.');
    const patient: Patient = {
      ...patientData, updatedAt: timestamp,
      lastVisitDate: patientData.lastVisitDate && patientData.lastVisitDate > date ? patientData.lastVisitDate : date,
      totalSpent: balance(patientData.totalSpent, calculated.amounts.grandTotal),
      outstandingBalance: balance(patientData.outstandingBalance, settlement.balanceDue),
    };

    const actor = clinicActor(user);
    const configuredPrefix = settings.get('billPrefix');
    const prefix = typeof configuredPrefix === 'string' ? configuredPrefix.trim().slice(0, 24) : '';
    const billNumber = `${prefix || 'CLN'}-${input.date.slice(0, 4)}-${input.requestId.replaceAll('-', '').toUpperCase()}`;
    const stockRecords = new Map(stockDocs.map(doc => {
      const item = asRecord<ClinicInventoryItem>(doc)!;
      return [item.id, { doc, item }];
    }));
    const stockChanges = [...quantities].map(([id, units], index) => {
      const record = stockRecords.get(id);
      if (!record) throw new SaleError(409, 'A pharmacy item changed. Reload before billing it.');
      const { doc, item } = record;
      const available = Math.round(item.currentStock * 1_000_000);
      if (!Number.isSafeInteger(available) || available < units) {
        throw new SaleError(409, `Insufficient stock for ${item.name}. Available quantity is ${Number.isFinite(item.currentStock) ? item.currentStock : 0}.`);
      }
      const movement: ClinicStockAdjustment = {
        id: `${billRef.id}-${index}`, date, itemId: id, itemName: item.name,
        ...(item.batchNumber ? { batchNumber: item.batchNumber } : {}),
        type: 'reduce', quantity: units / 1_000_000, reason: 'Sale', notes: billNumber, recordedBy: actor,
      };
      return { doc, id, currentStock: (available - units) / 1_000_000, movement };
    });
    const bill: ClinicBill = {
      id: billRef.id, billNumber, date, patientId: patient.id, patientName: patient.name,
      patientPhone: patient.phone ?? '', patientUhid: patient.uhid ?? '',
      ...(doctor ? { doctorId: doctor.id, doctorName: doctor.name } : { doctorName: 'Clinic General' }),
      items: calculated.items.map(line => {
        const item = line.type !== 'service' && line.itemId ? stockRecords.get(line.itemId)?.item : undefined;
        return item ? {
          ...line, name: item.unit ? `${item.name} (${item.unit})` : item.name,
          ...(item.batchNumber ? { batchNumber: item.batchNumber } : {}),
          ...(item.expiryDate ? { expiryDate: item.expiryDate } : {}),
        } : line;
      }),
      ...calculated.amounts, ...settlement, paymentMethod: input.paymentMethod,
      ...(input.transactionRef ? { transactionRef: input.transactionRef } : {}),
      ...(input.notes ? { notes: input.notes } : {}),
      createdAt: timestamp, createdBy: actor, settlementVersion: 1,
    };
    const payment: ClinicPaymentRecord | undefined = bill.amountPaid ? {
      id: paymentRef.id, billId: bill.id, billNumber, patientId: patient.id, patientName: patient.name,
      amount: bill.amountPaid, kind: 'payment', paymentMethod: bill.paymentMethod, paymentDate: date, recordedBy: actor,
      ...(bill.transactionRef ? { transactionRef: bill.transactionRef } : {}), notes: 'Initial billing payment',
    } : undefined;
    const audit: ClinicAuditLog = {
      id: auditRef.id, timestamp, actorName: actor, actorUid: user.uid, actorRole,
      action: 'created_bill', resource: 'Billing', details: `Posted bill #${billNumber}`,
    };

    tx.create(billRef, bill);
    if (before) tx.update(patientRef, {
      totalSpent: patient.totalSpent, outstandingBalance: patient.outstandingBalance,
      lastVisitDate: patient.lastVisitDate, updatedAt: patient.updatedAt,
    });
    else tx.create(patientRef, patient);
    for (const change of stockChanges) {
      tx.update(change.doc.ref, { currentStock: change.currentStock });
      tx.create(movements.doc(change.movement.id), change.movement);
    }
    if (payment) tx.create(paymentRef, payment);
    tx.create(auditRef, audit);
    tx.create(receiptRef, { signature, patientKey: patientRef.id, stockKeys: stockChanges.map(change => change.doc.id) });
    return {
      bill, patient, payment, audit,
      inventory: stockChanges.map(({ id, currentStock }) => ({ id, currentStock })),
      movements: stockChanges.map(change => change.movement),
    };
  });
}
