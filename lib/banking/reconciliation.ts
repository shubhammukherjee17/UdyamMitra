import { z } from 'zod';
import Papa from 'papaparse';
import type { Expense, Transaction } from '@/types';
import { isPostedTransaction, moneyPaise } from '@/lib/parties/ledger';

export const statementRowLimit = 200;
export const statementFileLimit = 256 * 1024;
const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const paise = z.number().int().min(-100_000_000_000).max(100_000_000_000);
const movementKind = z.enum(['payment', 'expense']);
const statementLine = z.strictObject({
  date: z.iso.date(),
  reference: z.string().trim().min(1).max(128),
  description: z.string().trim().max(300),
  amountPaise: paise.refine(amount => amount !== 0),
});
export const reconciliationRequest = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('import'), businessId: id, accountId: id, openingPaise: paise, closingPaise: paise,
    rows: z.array(statementLine).min(1).max(statementRowLimit),
  }),
  z.strictObject({
    action: z.literal('match'), businessId: id, accountId: id, rowId: id, kind: movementKind, recordId: id, matchId: z.uuid(),
  }),
  z.strictObject({
    action: z.literal('unmatch'), businessId: id, accountId: id, rowId: id, matchId: z.uuid(),
  }),
]);

export type ReconciliationRequest = z.infer<typeof reconciliationRequest>;
export type BankStatementLine = z.infer<typeof statementLine>;
export type StatementMatch = { kind: z.infer<typeof movementKind>; recordId: string; matchId: string };
export type StatementRow = BankStatementLine & { id: string; statementId: string; position: number; match?: StatementMatch };
export type BankStatement = { id: string; firstDay: string; lastDay: string; openingPaise: number; closingPaise: number; rowCount: number; importedAt: string };
export type MatchCandidate = { kind: StatementMatch['kind']; recordId: string; amountPaise: number; date: string; label: string; references: string[] };

export function parseStatementMoney(value: string) {
  const text = value.trim();
  if (!/^-?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(text)) {
    throw new Error('Use INR amounts with up to two decimal places.');
  }
  const [rupees, fraction = ''] = text.replace(/[-,]/g, '').split('.');
  return paise.parse((Number(rupees) * 100 + Number(fraction.padEnd(2, '0'))) * (text.startsWith('-') ? -1 : 1));
}

export function parseStatementCsv(source: string) {
  const parsed = Papa.parse<string[]>(source, { skipEmptyLines: 'greedy' });
  if (parsed.errors.length) throw new Error('Could not read this CSV. Check the delimiter and quotes.');
  const [header, ...rows] = parsed.data;
  const normal = header?.map(value => value.trim().toLowerCase());
  const required = ['date', 'transaction id', 'description', 'debit', 'credit'];
  if (!normal || normal.length !== required.length || new Set(normal).size !== required.length ||
    required.some(name => !normal.includes(name))) {
    throw new Error('Use the CSV columns Date, Transaction ID, Description, Debit, and Credit.');
  }
  if (!rows.length || rows.length > statementRowLimit) throw new Error(`Include 1 to ${statementRowLimit} transaction rows per CSV.`);
  const indexes = required.map(name => normal.indexOf(name));
  return rows.map((row, index) => {
    const [date, reference, description, debitText, creditText] = indexes.map(column => row[column]?.trim());
    try {
      if (row.length !== required.length) throw new Error('Check the number of columns.');
      const debit = debitText ? parseStatementMoney(debitText) : 0;
      const credit = creditText ? parseStatementMoney(creditText) : 0;
      if (debit < 0 || credit < 0 || (debit > 0) === (credit > 0)) throw new Error('Enter either a positive debit or a positive credit.');
      const line = statementLine.safeParse({ date, reference, description, amountPaise: credit - debit });
      if (!line.success) throw new Error('Check the YYYY-MM-DD date, transaction ID, and description.');
      return line.data;
    } catch (error) {
      throw new Error(`Row ${index + 2}. ${error instanceof Error && !(error instanceof z.ZodError) ? error.message : 'Amount is outside the supported range.'}`);
    }
  });
}

export function statementTotals(openingPaise: number, closingPaise: number, rows: Pick<StatementRow, 'amountPaise' | 'match'>[]) {
  const matched = rows.filter(row => row.match);
  const reconciledPaise = openingPaise + matched.reduce((total, row) => total + row.amountPaise, 0);
  return { matched: matched.length, unmatched: rows.length - matched.length, reconciledPaise, differencePaise: closingPaise - reconciledPaise };
}

const indiaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

function recordedPaise(amount: number) {
  const units = moneyPaise(amount);
  return units > 0 && Math.abs(amount - units / 100) < 1e-8 ? units : 0;
}

export function paymentCandidate(row: Transaction, accountId: string, invoiceNumber?: string): MatchCandidate | null {
  if (!['payment_in', 'payment_out'].includes(row.type) || !isPostedTransaction(row) || (row.bankAccountId && row.bankAccountId !== accountId)) return null;
  const amountPaise = recordedPaise(row.grandTotal);
  const day = z.iso.date().safeParse(row.date?.slice(0, 10));
  if (amountPaise <= 0 || !day.success) return null;
  const date = row.paymentSource === 'collection' ? new Date(row.date) : null;
  return { kind: 'payment', recordId: row.id, amountPaise: row.type === 'payment_in' ? amountPaise : -amountPaise,
    date: date && Number.isFinite(date.getTime()) ? indiaDate.format(date) : day.data,
    label: [row.number, row.partyName].filter(Boolean).join(' · '), references: [row.number, ...(invoiceNumber ? [invoiceNumber] : [])] };
}

export function expenseCandidate(row: Expense): MatchCandidate | null {
  const amountPaise = recordedPaise(row.amount);
  const date = z.iso.date().safeParse(row.date?.slice(0, 10));
  if (!date.success || amountPaise <= 0 || row.isInventoryLoss || !['bank', 'upi', 'card'].includes(row.paymentMethod)) return null;
  return { kind: 'expense', recordId: row.id, amountPaise: -amountPaise, date: date.data, label: row.categoryName || 'Expense', references: [] };
}

export function exactCandidate(row: BankStatementLine, candidates: MatchCandidate[]) {
  const sameDay = candidates.filter(entry => entry.amountPaise === row.amountPaise && entry.date === row.date);
  const withReference = sameDay.filter(entry => entry.references.some(reference => reference?.trim().toLowerCase() === row.reference.toLowerCase()));
  const suggestions = withReference.length ? withReference : sameDay;
  return suggestions.length === 1 ? suggestions[0] : undefined;
}
