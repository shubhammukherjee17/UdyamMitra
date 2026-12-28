import type { Auth } from 'firebase-admin/auth';
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';

// Operator-only code. Never expose these transitions in a browser route.
export async function reviewCase(ref: DocumentReference, caseId: string, release = false) {
  return ref.firestore.runTransaction(async tx => {
    const doc = await tx.get(ref);
    const data = doc.data();
    if (!data?.deletion || data.deletion.caseId !== caseId || data.frozenAt || data.freezing ||
        data.deletion.status !== (release ? 'review' : 'pending')) throw new Error('Case changed or unavailable.');
    const status = release ? 'pending' : 'review';
    const action = release ? 'Returned to pending' : 'Review started';
    tx.update(ref, {
      'deletion.status': status, revision: data.revision + 1,
      events: [...data.events.slice(-19), { at: Date.now(), action }],
    });
  });
}

function requireReview(data: FirebaseFirestore.DocumentData | undefined, caseId: string) {
  if (!caseId || data?.deletion?.caseId !== caseId || data.deletion.status !== 'review') {
    throw new Error('Review required.');
  }
}

async function ensureDetached(db: Firestore, uid: string) {
  const queries = [
    db.collection('businesses').where('ownerId', '==', uid),
    db.collectionGroup('members').where('uid', '==', uid).where('status', '==', 'active'),
    db.collection('_recoveryVault').doc(uid).collection('points'),
    db.collection('_recoveryReservations').where('uid', '==', uid),
  ];
  const blockers = await Promise.all(queries.map(query => query.limit(1).select().get()));
  if (blockers.some(result => !result.empty)) throw new Error('Resolve business access and recovery data before proceeding.');
  // Legacy members may have no uid or status field. Recheck known paths directly.
  const profile = db.collection('users').doc(uid);
  const data = (await profile.get()).data();
  const ids = new Set<string>();
  for (const id of [data?.currentBusinessId, ...(Array.isArray(data?.businesses)
    ? data.businesses.map((entry: { businessId?: string }) => entry?.businessId) : [])]) {
    if (typeof id === 'string' && id && !id.includes('/')) ids.add(id);
  }
  const paths = [...ids].map(id => db.collection('businesses').doc(id).collection('members').doc(uid));
  for (let i = 0; i < paths.length; i += 50) {
    const members = await db.getAll(...paths.slice(i, i + 50));
    if (members.some(member => member.exists && (member.get('status') ?? 'active') === 'active')) {
      throw new Error('Resolve linked membership before proceeding.');
    }
  }
  const nested = await profile.listCollections();
  if (nested.length) throw new Error('Review profile subcollections before proceeding.');
}

export async function freezeCase(auth: Auth, ref: DocumentReference, caseId: string) {
  await ensureDetached(ref.firestore, ref.id);
  const started = await ref.firestore.runTransaction(async tx => {
    const doc = await tx.get(ref);
    requireReview(doc.data(), caseId);
    if (doc.get('frozenAt')) return false;
    tx.update(ref, { freezing: true });
    return true;
  });
  if (!started) return;
  await auth.updateUser(ref.id, { disabled: true });
  await auth.revokeRefreshTokens(ref.id);
  await ref.firestore.runTransaction(async tx => {
    const doc = await tx.get(ref);
    requireReview(doc.data(), caseId);
    if (!doc.get('frozenAt')) tx.update(ref, { frozenAt: Date.now(), freezing: false });
  });
}

export async function finishCase(auth: Auth, ref: DocumentReference, caseId: string) {
  const db = ref.firestore;
  const uid = ref.id;
  const doc = await ref.get();
  requireReview(doc.data(), caseId);
  const frozen = doc.get('frozenAt');
  if (!Number.isSafeInteger(frozen) || Date.now() - frozen < 65 * 60000) {
    throw new Error('Wait until the disabled account has drained existing sessions.');
  }
  await ensureDetached(db, uid);
  const user = await auth.getUser(uid).catch(error => {
    if (error.code !== 'auth/user-not-found') throw error;
    return null;
  });
  if (user) {
    if (!user.disabled || Date.parse(user.metadata.lastSignInTime) > frozen) throw new Error('Identity changed.');
    await auth.deleteUser(uid);
  }
  // A retry after Auth deletion finishes the same atomic Firestore cleanup.
  await db.runTransaction(async tx => {
    const current = await tx.get(ref);
    requireReview(current.data(), caseId);
    if (current.get('frozenAt') !== frozen) throw new Error('Case changed.');
    for (const name of ['users', '_aiRequestLimits', '_teamInviteDelivery', '_recoveryVault']) {
      tx.delete(db.collection(name).doc(uid));
    }
    tx.delete(ref);
    tx.create(db.collection('_privacyReceipts').doc(caseId), {
      requested: current.get('deletion.requested'), completed: Date.now(),
      expires: Date.now() + 90 * 86400000,
    });
  });
}

export async function expireReceipts(db: Firestore) {
  const due = await db.collection('_privacyReceipts').where('expires', '<=', Date.now()).limit(100).select().get();
  if (!due.empty) {
    const batch = db.batch();
    for (const doc of due.docs) batch.delete(doc.ref);
    await batch.commit();
  }
  return due.size;
}
