import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { reminderDefaults, type ReminderAlert, type ReminderKind, type ReminderRequest, type ReminderScan } from '@/lib/reminders/model';
import { reminderAlerts, reminderHistory, reminderScheduleRef, scanWorkspaceReminders } from '@/lib/reminders/runner';
import { SaleError } from '@/lib/sales/server';
import { hasPermissionLevel } from '@/types/team';

export async function manageReminders(db: Firestore, uid: string, request: ReminderRequest, now = Date.now()) {
  const business = db.collection('businesses').doc(request.businessId);
  if (request.action === 'run') return scanWorkspaceReminders(business, now, Date.now() + 40_000, uid);
  const ref = reminderScheduleRef(business);
  return db.runTransaction(async tx => {
    if ((await tx.get(business)).get('ownerId') !== uid) throw new SaleError(403, 'Only the workspace owner can change reminder settings.');
    const current = await tx.get(ref);
    const { preferences } = request;
    const previous = current.get('preferences');
    const changed = Object.entries(preferences).some(([key, value]) => previous?.[key] !== value);
    if (changed) {
      tx.set(ref, { preferences, lease: FieldValue.delete(), progress: FieldValue.delete(),
        wakeAt: preferences.invoices || preferences.stock ? now : FieldValue.delete() }, { merge: true });
    }
    return { preferences };
  });
}

export async function listReminders(db: Firestore, uid: string, businessId: string, after: string | null) {
  const business = db.collection('businesses').doc(businessId);
  const alerts = business.collection(reminderAlerts);
  return db.runTransaction(async tx => {
    const [workspace, member] = await tx.getAll(business, business.collection('members').doc(uid));
    const owner = workspace.exists && workspace.get('ownerId') === uid;
    const active = workspace.exists && member.exists && [undefined, 'active'].includes(member.get('status'));
    const kinds = (['sales', 'inventory'] as const).filter(kind => owner ||
      (active && hasPermissionLevel(member.get('permissions'), null, kind, 'view')));
    if (!kinds.length) throw new SaleError(403, 'You do not have access to workspace reminders.');

    let query = (kinds.length === 1 ? alerts.where('kind', '==', kinds[0]) : alerts).orderBy('deliveredAt', 'desc');
    if (after) {
      const cursor = await tx.get(alerts.doc(after));
      if (!cursor.exists || !kinds.includes(cursor.get('kind') as ReminderKind)) throw new SaleError(400, 'This reminders page is unavailable.');
      query = query.startAfter(cursor);
    }
    const page = await tx.get(query.limit(26));
    const documents = page.docs.slice(0, 25);
    const next = page.size > 25 ? documents.at(-1)?.id ?? null : null;
    const schedule = owner ? await tx.get(reminderScheduleRef(business)) : null;
    const history = owner ? await tx.get(business.collection(reminderHistory).orderBy('finishedAt', 'desc').limit(20)) : null;
    return {
      owner, next, alerts: documents.map(doc => ({ ...doc.data(), id: doc.id }) as ReminderAlert),
      ...(owner ? { preferences: schedule?.get('preferences') as typeof reminderDefaults | undefined ?? reminderDefaults,
        history: history?.docs.map(doc => ({ ...doc.data(), id: doc.id }) as ReminderScan) ?? [] } : {}),
    };
  });
}
