import { cert, deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFile } from 'node:fs/promises';

const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const jobs = config.crons.map(job => job.path.split('/')[2]);
const account = JSON.parse(process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT || '{}');
if (!process.argv[2] || account.project_id !== process.argv[2] || process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('Provide the expected project ID and matching production credentials.');
}
const app = initializeApp({ credential: cert(account) });
try {
  const db = getFirestore(app);
  const docs = await db.getAll(...jobs.map(job => db.collection('_jobStatus').doc(job)));
  const now = Date.now();
  for (const doc of docs) {
    const { state, started, lastSuccess, durationMs } = doc.data() ?? {};
    const status = !state ? 'unobserved' : state === 'running' && now - started > 90000 ? 'interrupted'
      : state === 'ok' && (!lastSuccess || now - lastSuccess > 27 * 3600000) ? 'overdue' : state;
    console.log(doc.id, status, lastSuccess ? new Date(lastSuccess).toISOString() : '-', durationMs ?? '-');
    if (doc.id === 'health') {
      const privacy = doc.get('counts.privacy');
      if (privacy) console.log('Privacy queue', privacy);
      if (privacy === 'overdue' || privacy === 'due-soon') process.exitCode = 1;
    }
    if (status !== 'ok') process.exitCode = 1;
  }
} finally { await deleteApp(app); }
