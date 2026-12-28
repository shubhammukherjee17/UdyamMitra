import { randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { SaleError } from '@/lib/sales/server';

const revision = z.number().int().nonnegative().safe();
export const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('status') }),
  z.strictObject({ action: z.literal('export') }),
  z.strictObject({ action: z.literal('revoke') }),
  z.strictObject({ action: z.literal('cloud'), enabled: z.boolean(), revision }),
  z.strictObject({ action: z.literal('request'), confirmation: z.literal('DELETE'), revision }),
  z.strictObject({ action: z.literal('cancel'), caseId: z.uuid(), revision }),
]);

export function requireRecentLogin(authTime: number, now = Date.now()) {
  const age = now - authTime * 1000;
  if (!Number.isFinite(age) || age > 300000 || age < -60000) {
    throw new SaleError(401, 'Verify your identity again before continuing.');
  }
}

export type PrivacyState = {
  revision: number;
  cloud: boolean;
  deletion: null | { caseId: string; status: 'pending' | 'review'; requested: number; due: number };
  events: { at: number; action: string }[];
};
export function state(data?: FirebaseFirestore.DocumentData): PrivacyState {
  return {
    revision: data?.revision ?? 0,
    cloud: data?.cloud !== false,
    deletion: data?.deletion ?? null,
    events: data?.events ?? [],
  };
}

type Change = Extract<z.infer<typeof command>, { revision: number }>;
export function updatePrivacy(db: Firestore, uid: string, change: Change) {
  const ref = db.collection('_accountPrivacy').doc(uid);
  return db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    const current = state(doc.data());
    const conflict = () => new SaleError(409, 'Account status changed. Refresh before trying again.');
    if (current.revision !== change.revision || current.deletion?.status === 'review') throw conflict();
    const now = Date.now();
    let action: string;
    if (change.action === 'cloud') {
      if (current.deletion) throw conflict();
      if (current.cloud === change.enabled) return current;
      current.cloud = change.enabled;
      action = change.enabled ? 'Cloud AI enabled' : 'Cloud AI disabled';
    } else if (change.action === 'request') {
      if (current.deletion) throw conflict();
      const due = now + 30 * 86400000;
      current.deletion = { caseId: randomUUID(), requested: now, due, status: 'pending' };
      action = 'Deletion requested';
    } else {
      if (current.deletion?.caseId !== change.caseId) throw conflict();
      current.deletion = null;
      action = 'Deletion cancelled';
    }
    current.revision++;
    current.events = [...current.events.slice(-19), { at: now, action }];
    // Whole-document replacement removes the queue index field on cancellation.
    tx.set(ref, current.deletion ? { ...current, due: current.deletion.due } : current);
    return current;
  });
}

export async function privacyDeadline(db: Firestore, now = Date.now()) {
  const oldest = await db.collection('_accountPrivacy').orderBy('due').limit(1).select('due').get();
  if (oldest.empty) return 'clear';
  const remaining = oldest.docs[0].get('due') - now;
  return remaining <= 0 ? 'overdue' : remaining <= 7 * 86400000 ? 'due-soon' : 'pending';
}
