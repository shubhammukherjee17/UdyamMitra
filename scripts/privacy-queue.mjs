import { cert, deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { reviewCase, freezeCase, finishCase } from '../lib/account/review.ts';

const [, , projectId, command = 'list', id, confirmation] = process.argv;
const account = JSON.parse(process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT || '{}');
if (!projectId || projectId !== account.project_id || process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Supply the expected project ID and matching production credentials.');
}
const app = initializeApp({ credential: cert(account), projectId });
try {
  const db = getFirestore(app);
  const queue = db.collection('_accountPrivacy');
  if (command === 'list') {
    let page = queue.orderBy('due').limit(50);
    if (id) {
      const cursor = await queue.where('deletion.caseId', '==', id).limit(2).get();
      if (cursor.size !== 1) throw new Error('Refresh the queue. Cursor unavailable.');
      page = page.startAfter(cursor.docs[0]);
    }
    const rows = await page.get();
    console.log('Earliest open cases', rows.size);
    for (const row of rows.docs) {
      const { caseId, status, due } = row.get('deletion');
      console.log(caseId, row.get('frozenAt') ? 'frozen' : row.get('freezing') ? 'freezing' : status, new Date(due).toISOString());
    }
  } else {
    if (!/^[a-f0-9-]{36}$/.test(id ?? '')) throw new Error('An exact case reference is required.');
    const rows = await queue.where('deletion.caseId', '==', id).limit(2).get();
    if (rows.size !== 1) throw new Error('Expected one active case.');
    const ref = rows.docs[0].ref;
    if (command === 'review' || command === 'release') await reviewCase(ref, id, command === 'release');
    else if (command === 'freeze' && confirmation === '--reviewed') await freezeCase(getAuth(app), ref, id);
    else if (command === 'finish' && confirmation === '--confirm-permanent-removal') await finishCase(getAuth(app), ref, id);
    else throw new Error('Check the operation and confirmation in RELEASE_AUDIT.md.');
    console.log(command, id, 'done');
  }
} finally {
  await deleteApp(app);
}
