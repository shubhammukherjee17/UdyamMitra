import { createHash } from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type { Expense, Transaction } from '@/types';
import { expenseCandidate, paymentCandidate, type BankStatement, type ReconciliationRequest, type StatementRow } from '@/lib/banking/reconciliation';
import { requireLedgerAccess, requireLedgerEdit, SaleError } from '@/lib/sales/server';

const digest = (input: unknown) => createHash('sha256').update(JSON.stringify(input)).digest('hex');

export async function saveReconciliation(db: Firestore, uid: string, input: ReconciliationRequest) {
  const business = db.collection('businesses').doc(input.businessId);
  const account = business.collection('bank_accounts').doc(input.accountId);
  const rows = account.collection('statement_rows');
  const claims = business.collection('_bankMatches');

  return db.runTransaction(async tx => {
    await requireLedgerEdit(tx, business, uid, 'banking');
    const bank = await tx.get(account);
    if (bank.get('type') !== 'bank') throw new SaleError(404, 'Bank account not found.');

    if (input.action === 'import') {
      const entries = input.rows.map(row => ({ ...row, reference: row.reference.trim() }));
      const references = entries.map(row => row.reference);
      if (new Set(references).size !== entries.length) throw new SaleError(400, 'Each CSV row needs its own unique bank transaction ID.');
      const calculated = entries.reduce((total, row) => total + row.amountPaise, input.openingPaise);
      if (calculated !== input.closingPaise) throw new SaleError(400, 'Opening balance plus CSV credits minus debits must equal the closing balance.');
      const normalized = [...entries].sort((a, b) => a.reference < b.reference ? -1 : a.reference > b.reference ? 1 : 0);
      const statementId = digest([input.openingPaise, input.closingPaise, normalized]);
      const statementRef = account.collection('statements').doc(statementId);
      if ((await tx.get(statementRef)).exists) return { statementId, alreadyImported: true };

      const rowRefs = references.map(reference => rows.doc(digest(reference)));
      if ((await tx.getAll(...rowRefs)).some(doc => doc.exists)) {
        throw new SaleError(409, 'This file overlaps a saved statement. Import only new transaction IDs with matching opening and closing balances.');
      }
      const days = entries.map(row => row.date).sort();
      const statement: Omit<BankStatement, 'id'> = {
        firstDay: days[0], lastDay: days[days.length - 1], openingPaise: input.openingPaise, closingPaise: input.closingPaise,
        rowCount: entries.length, importedAt: new Date().toISOString(),
      };
      tx.create(statementRef, { ...statement, importedBy: uid });
      entries.forEach((row, position) => tx.create(rowRefs[position], { ...row, statementId, position }));
      if (!bank.get('hasStatements')) tx.update(account, { hasStatements: true });
      return { statementId, alreadyImported: false };
    }

    const rowRef = rows.doc(input.rowId);
    const row = (await tx.get(rowRef)).data() as Omit<StatementRow, 'id'> | undefined;
    if (!row) throw new SaleError(404, 'Statement row not found.');

    if (input.action === 'unmatch') {
      if (!row.match) return { saved: true };
      if (row.match.matchId !== input.matchId) throw new SaleError(409, 'This row was updated. Reload the statement.');
      const claimRef = claims.doc(`${row.match.kind}-${row.match.recordId}`);
      const claim = await tx.get(claimRef);
      if (claim.get('matchId') !== input.matchId || claim.get('rowId') !== input.rowId || claim.get('accountId') !== input.accountId) {
        throw new SaleError(409, 'The match could not be verified. Reload the statement.');
      }
      tx.update(rowRef, { match: FieldValue.delete() });
      tx.delete(claimRef);
      return { saved: true };
    }

    if (row.match) {
      if (row.match.kind === input.kind && row.match.recordId === input.recordId) return { saved: true };
      throw new SaleError(409, 'This row already has a match.');
    }
    const claimRef = claims.doc(`${input.kind}-${input.recordId}`);
    await requireLedgerAccess(tx, business, uid, input.kind === 'expense' ? 'expenses' : row.amountPaise > 0 ? 'sales' : 'purchases', 'view');
    const [record, claim] = await tx.getAll(business.collection(input.kind === 'payment' ? 'transactions' : 'expenses').doc(input.recordId), claimRef);
    if (!record.exists) throw new SaleError(404, 'Recorded movement not found.');
    const candidate = input.kind === 'payment'
      ? paymentCandidate({ ...record.data(), id: record.id } as Transaction, account.id)
      : expenseCandidate({ ...record.data(), id: record.id } as Expense);
    if (!candidate || candidate.amountPaise !== row.amountPaise) throw new SaleError(409, 'Choose a recorded movement with the same amount and direction.');
    if (claim.exists) throw new SaleError(409, 'This movement is already matched to a bank statement row.');
    const match = { kind: input.kind, recordId: input.recordId, matchId: input.matchId };
    tx.update(rowRef, { match });
    tx.create(claimRef, { accountId: input.accountId, rowId: input.rowId, matchId: input.matchId, matchedBy: uid, matchedAt: new Date().toISOString() });
    return { saved: true };
  });
}
