import type { CollectionReference, DocumentReference, DocumentSnapshot, Transaction } from 'firebase-admin/firestore';
import { SaleError } from '@/lib/sales/server';
import { hasPermissionLevel } from '@/types/team';
import { isClinicIndustry } from '@/lib/workspace/clinicIndustry';

export async function clinicRecord(tx: Transaction, collection: CollectionReference, id: string, label: string) {
  const direct = await tx.get(collection.doc(id));
  if (direct.exists) return direct;

  // Older clinic screens saved the logical ID inside an auto-ID document.
  const legacy = await tx.get(collection.where('id', '==', id).limit(2));
  if (legacy.size !== 1) throw new SaleError(409, `${label} is unavailable. Reload the clinic workspace and try again.`);
  return legacy.docs[0];
}

export function asRecord<T>(snapshot: DocumentSnapshot) {
  return (snapshot.exists ? { id: snapshot.id, ...snapshot.data() } : undefined) as T | undefined;
}

export async function requireClinicEditor(tx: Transaction, business: DocumentReference, uid: string) {
  const [workspace, member] = await tx.getAll(business, business.collection('members').doc(uid));
  const owner = workspace.get('ownerId') === uid;
  const memberData = member.data();
  const active = memberData && (memberData.status === undefined || memberData.status === 'active');
  const mayEdit = active && (memberData.role === 'admin' ||
    hasPermissionLevel(memberData.permissions, null, 'clinic', 'edit'));
  const industry = workspace.get('industry');
  if (typeof industry !== 'string' || !isClinicIndustry(industry) || (!owner && !mayEdit)) {
    throw new SaleError(403, 'Clinic edit access is required for this workspace.');
  }
  return owner ? 'Owner/Admin' : 'Clinic staff';
}

export function clinicActor(user: { uid: string; name?: unknown }) {
  return typeof user.name === 'string' && user.name.trim() ? user.name.trim().slice(0, 200) : user.uid;
}
