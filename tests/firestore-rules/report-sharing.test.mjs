import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteField } from 'firebase/firestore';
import { PROJECT_ID, seedFirestore } from '../fixtures/firestore.mjs';

const sourcePath = 'report_snapshots/legacy_report';
const fixture = {
  businessId: 'biz_main',
  type: 'pnl',
  name: 'Sample private report',
  createdAt: '2026-11-10T12:00:00.000Z',
  createdBy: 'owner_user',
  dateRange: { start: '2026-11-01', end: '2026-11-10' },
  filters: { partyId: 'internal_party', itemId: 'all' },
  data: { sales: 5000, netProfit: 1000 },
};
const publicReport = {
  name: fixture.name,
  type: fixture.type,
  createdAt: fixture.createdAt,
  dateRange: fixture.dateRange,
  filters: { partyId: 'filtered', itemId: 'all' },
  data: fixture.data,
};

let env;
const dbFor = (uid) => uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore();

before(async () => {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (!/^127\.0\.0\.1:\d+$/.test(emulatorHost ?? '')) {
    throw new Error('Start the local Firestore emulator with npm run test:rules.');
  }
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: '127.0.0.1',
      port: Number(emulatorHost.split(':')[1]),
      rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
    },
  });
});

after(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await seedFirestore(env);
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await db.doc(sourcePath).set(fixture);
    await db.doc('report_snapshots/other_report').set({
      ...fixture, businessId: 'biz_other', createdBy: 'other_owner', name: 'Other business report',
    });
  });
});

function publish(db, link, report = publicReport) {
  const batch = db.batch();
  batch.set(link, { snapshotId: 'legacy_report', report });
  batch.update(db.doc(sourcePath), { shareId: link.id });
  return batch.commit();
}

test('Legacy and new snapshots admit only authorized reads and scoped lists', async () => {
  for (const uid of ['owner_user', 'manager_user']) {
    const db = dbFor(uid);
    const result = await assertSucceeds(db.collection('report_snapshots').where('businessId', '==', 'biz_main').get());
    assert.deepEqual(result.docs.map((document) => document.id), ['legacy_report']);
    await assertSucceeds(db.doc(sourcePath).get());
    await assertFails(db.collection('report_snapshots').get());
    await assertFails(db.collection('report_snapshots').where('businessId', '==', 'biz_other').get());
  }

  for (const uid of [null, 'other_owner', 'viewer_user', 'revoked_user']) {
    const db = dbFor(uid);
    await assertFails(db.doc(sourcePath).get());
    await assertFails(db.collection('report_snapshots').where('businessId', '==', 'biz_main').get());
  }

  const reader = dbFor('manager_user');
  await assertSucceeds(reader.doc('report_snapshots/new_report').set({ ...fixture, createdBy: 'manager_user' }));
  await assertFails(reader.doc('report_snapshots/forged_report').set(fixture));
  await assertFails(reader.doc('report_snapshots/other_business').set({
    ...fixture, businessId: 'biz_other', createdBy: 'manager_user',
  }));
  await assertFails(dbFor('owner_user').doc('report_snapshots/published_on_save').set({ ...fixture, shareId: 'some_link' }));
});

test('Only an owner can publish through a bound link carrying the public report fields', async () => {
  const owner = dbFor('owner_user');
  const guest = dbFor();
  const link = owner.collection('report_share_links').doc();
  await assertFails(guest.doc('report_share_links/legacy_report').get());
  await assertFails(owner.doc(sourcePath).update({ shareId: link.id }));
  await assertFails(link.set({ snapshotId: 'legacy_report', report: publicReport }));

  const reader = dbFor('manager_user');
  await assertFails(publish(reader, reader.collection('report_share_links').doc()));
  const outsider = dbFor('other_owner');
  await assertFails(publish(outsider, outsider.collection('report_share_links').doc()));
  await assertFails(publish(owner, owner.collection('report_share_links').doc('legacy_report')));
  await assertFails(publish(owner, link, { ...publicReport, businessId: fixture.businessId }));

  await assertSucceeds(publish(owner, link));
  const shared = await assertSucceeds(guest.doc(link.path).get());
  assert.deepEqual(shared.data().report, publicReport);
  await assertFails(guest.collection('report_share_links').get());
  await assertFails(owner.collection('report_share_links').get());
  await assertFails(guest.doc(sourcePath).get());
  await assertFails(owner.doc(sourcePath).update({ name: 'Edited snapshot' }));
  await assertFails(link.update({ 'report.name': 'Edited public report' }));
});

test('Revocation preserves the snapshot and deletion removes the active link', async () => {
  const owner = dbFor('owner_user');
  const guest = dbFor();
  const source = owner.doc(sourcePath);
  const firstLink = owner.collection('report_share_links').doc();
  await assertSucceeds(publish(owner, firstLink));
  await assertFails(source.update({ shareId: deleteField() }));
  await assertFails(firstLink.delete());
  await assertFails(source.delete());

  const revoke = owner.batch();
  revoke.delete(firstLink);
  revoke.update(source, { shareId: deleteField() });
  await assertSucceeds(revoke.commit());
  await assertFails(guest.doc(firstLink.path).get());
  assert.equal((await assertSucceeds(source.get())).data().shareId, undefined);

  const secondLink = owner.collection('report_share_links').doc();
  await assertSucceeds(publish(owner, secondLink));
  await assertSucceeds(guest.doc(secondLink.path).get());
  await assertFails(guest.doc(firstLink.path).get());

  const remove = owner.batch();
  remove.delete(secondLink);
  remove.delete(source);
  await assertSucceeds(remove.commit());
  await assertFails(guest.doc(secondLink.path).get());
  const remaining = await assertSucceeds(owner.collection('report_snapshots').where('businessId', '==', 'biz_main').get());
  assert.equal(remaining.empty, true);
});
