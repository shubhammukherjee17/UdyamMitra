import { z } from 'zod';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { receiptResult } from '@/lib/ai/results';
import { receiptPreview } from '@/lib/ai/receipt';
import { readSalesBody, requireLedgerEdit, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { writePurchases } from '@/lib/purchases/purchaseIndex';
import type { Transaction } from '@/types';

const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const schema = z.strictObject({ businessId: id, partyId: id, requestId: z.uuid(), receipt: receiptResult });

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to save a draft.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again.');
    const input = schema.safeParse(await readSalesBody(request, 65536));
    if (!input.success) throw new SaleError(400, 'Invalid receipt.');
    const { businessId, partyId, requestId, receipt } = input.data;
    const db = getFirestore(app);
    const business = db.collection('businesses').doc(businessId);
    const ref = business.collection('transactions').doc('draft-' + requestId);
    const invoice = await db.runTransaction(async tx => {
      await requireLedgerEdit(tx, business, user.uid, 'purchases');
      const existing = await tx.get(ref);
      if (existing.exists) {
        if (existing.get('type') !== 'purchase_invoice' || existing.get('recordedBy') !== user.uid)
          throw new SaleError(409, 'Draft ID already used.');
        return { ...existing.data(), id: ref.id };
      }
      if (partyId !== 'walk-in' && (await tx.get(business.collection('parties').doc(partyId))).get('type') !== 'vendor')
        throw new SaleError(400, 'Choose a vendor.');
      const draft: Omit<Transaction, 'id'> = {
        type: 'purchase_invoice', status: 'draft', number: receipt.number ?? 'PI-AI-' + requestId.slice(0, 8),
        date: receipt.date ?? new Date().toISOString(), partyId, partyName: receipt.vendorName ?? '',
        ...receiptPreview(receipt), amountPaid: 0, tags: ['AI Generated'], category: 'Scanned Receipt', recordedBy: user.uid,
      };
      tx.create(ref, draft);
      const row = { ...draft, id: ref.id };
      writePurchases(tx, business, [{ row }]);
      return row;
    });
    return Response.json({ invoice });
  } catch (error) {
    return saleErrorResponse(error, 'Purchase draft failed:', 'Could not save draft.');
  }
}
