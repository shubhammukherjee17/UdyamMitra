import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { PROJECT_ID, seedFirestore } from '../fixtures/firestore.mjs';

const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
const emulator = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(emulator ?? '', /^127\.0\.0\.1:\d+$/);
const firestore = { host: '127.0.0.1', port: Number(emulator.split(':')[1]) };
const root = 'businesses/biz_main';
const itemPath = root + '/items/sample-item';
const resolver = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`../../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    if (specifier === './vcardParser') {
      return nextResolve(new URL('../../lib/import/vcardParser.ts', import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});
const { commitStock } = await import('../../lib/inventory/commitStock.ts');
const { stockAt } = await import('../../lib/inventory/stock.ts');
let env;

function client(uid = 'owner_user') {
  return env.authenticatedContext(uid).firestore();
}

function adjust(type, quantity, godownId = '') {
  return { kind: 'adjust', itemId: 'sample-item', change: { type, quantity, godownId }, reason: 'Stock check' };
}

function transfer(quantity, fromGodownId = 'north', toGodownId = 'south') {
  return { kind: 'transfer', itemId: 'sample-item', quantity, fromGodownId, toGodownId };
}

function submit(db, id, operation) {
  return commitStock(db, 'biz_main', id, operation);
}

async function balances(db) {
  const item = (await db.doc(itemPath).get({ source: 'server' })).data();
  return [item.currentStock, stockAt(item, 'north'), stockAt(item, 'south'), stockAt(item, '')];
}

async function movements(db, collection) {
  return (await db.collection(`${root}/${collection}`).get({ source: 'server' })).docs.map((record) => record.data());
}

before(async () => {
  env = await initializeTestEnvironment({ projectId: PROJECT_ID, firestore: { ...firestore, rules } });
});
after(async () => {
  await env?.cleanup();
  resolver.deregister();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seedFirestore(env);
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = db.batch();
    batch.set(db.doc(itemPath), {
      type: 'product', name: 'Synthetic Rice', openingStock: 12, currentStock: 12, lowStockAlertLimit: 2,
      stockByGodown: [{ godownId: 'north', quantity: 6 }, { godownId: 'south', quantity: 2 }],
    });
    batch.set(db.doc(root + '/godowns/north'), { name: 'North' });
    batch.set(db.doc(root + '/godowns/south'), { name: 'South' });
    batch.set(db.doc('businesses/biz_other/godowns/foreign'), { name: 'Foreign' });
    await batch.commit();
  });
});

test('adjustment uses real location availability and logs only successful changes', async () => {
  const db = client();
  await submit(db, 'pool-reduce', adjust('reduce', 1.25));
  await submit(db, 'north-add', adjust('add', 2.5, 'north'));
  await assert.rejects(submit(db, 'pool-overdraw', adjust('reduce', 3)), /global pool/);
  await assert.rejects(submit(db, 'north-overdraw', adjust('reduce', 9, 'north')), /selected godown/);
  await assert.rejects(submit(db, 'invalid-quantity', adjust('add', Infinity)), /valid stock quantity/);
  assert.deepEqual(await balances(client()), [13.25, 8.5, 2, 2.75]);
  const log = await movements(db, 'stock_adjustments');
  assert.deepEqual(log.map(({ type, quantity, godownId }) => [type, quantity, godownId]).sort(),
    [['add', 2.5, 'north'], ['reduce', 1.25, null]]);
});

test('transfer conserves total stock and rejects missing, identical, and overdrawn godowns', async () => {
  const db = client('storekeeper_user');
  await submit(db, 'transfer-1', transfer(3.5));
  await assert.rejects(submit(db, 'overdraw', transfer(3)), /source godown/);
  await assert.rejects(submit(db, 'same-place', transfer(1, 'north', 'north')), /different godowns/);
  await assert.rejects(submit(db, 'another-workspace', transfer(1, 'north', 'foreign')), /no longer available/);
  assert.deepEqual(await balances(client()), [12, 2.5, 5.5, 4]);
  const log = await movements(db, 'stock_transfers');
  assert.equal(log.length, 1);
  assert.equal(log[0].itemName, 'Synthetic Rice');
  assert.equal(log[0].quantity, 3.5);
});

test('overlapping transfer and adjustment cannot oversell the source godown', async () => {
  const results = await Promise.allSettled([
    submit(client(), 'concurrent-transfer', transfer(4)),
    submit(client('storekeeper_user'), 'concurrent-reduce', adjust('reduce', 4, 'north')),
  ]);
  assert.equal(results.filter(({ status }) => status === 'fulfilled').length, 1);
  const [total, north, south, pool] = await balances(client());
  assert.equal(north, 2);
  assert.equal(pool, 4);
  assert.equal(total, north + south + pool);
  assert.equal((await movements(client(), 'stock_transfers')).length + (await movements(client(), 'stock_adjustments')).length, 1);
});

test('concurrent retry applies a request once and can return newer state after reload', async () => {
  const action = transfer(2);
  const results = await Promise.all([
    submit(client(), 'same-transfer', action),
    submit(client('storekeeper_user'), 'same-transfer', action),
  ]);
  assert.equal(results.filter(({ applied }) => applied).length, 1);
  assert.deepEqual(await balances(client()), [12, 4, 4, 4]);
  await submit(client(), 'later-adjustment', adjust('add', 3));
  const replay = await submit(client(), 'same-transfer', action);
  assert.equal(replay.applied, false);
  assert.equal(replay.transfer.quantity, 2);
  assert.equal(replay.item.currentStock, 15);
  await assert.rejects(submit(client(), 'same-transfer', transfer(1)), /different changes/);
  assert.equal((await movements(client(), 'stock_transfers')).length, 1);
});

test('a physical count cannot overwrite a concurrent stock movement or replay twice', async () => {
  const count = { ...adjust('set', 3, 'north'), expectedRevision: 0 };
  const results = await Promise.allSettled([
    submit(client(), 'count-a', count),
    submit(client('storekeeper_user'), 'count-b', { ...adjust('set', 1, 'north'), expectedRevision: 0 }),
  ]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(results.find(r => r.status === 'rejected').reason.message, /Stock changed/);
  const first = results[0].status === 'fulfilled';
  const saved = first ? count : { ...adjust('set', 1, 'north'), expectedRevision: 0 };
  await submit(client(), 'restock', adjust('add', 1, 'north'));
  assert.equal((await submit(client(), first ? 'count-a' : 'count-b', saved)).applied, false);
  await assert.rejects(submit(client(), 'stale', count), /Stock changed/);
  assert.deepEqual(await balances(client()), first ? [10, 4, 2, 4] : [8, 2, 2, 4]);
  assert.equal((await movements(client(), 'stock_adjustments')).length, 2);
});

test('absolute counts use current stock, including multi-location edits and no-op retries', async () => {
  const db = client();
  await submit(db, 'count-no-change', adjust('set', 4));
  await submit(db, 'concurrent-restock', adjust('add', 2));
  assert.equal((await submit(db, 'count-no-change', adjust('set', 4))).applied, false);
  assert.deepEqual(await balances(client()), [14, 6, 2, 6]);
  const edit = {
    kind: 'edit', itemId: 'sample-item',
    details: {
      type: 'product', name: 'Updated Rice', unit: 'KG', description: 'Sample',
      purchasePrice: 25, salePrice: 29, salePercent: 16, taxRate: 5, lowStockAlertLimit: 2,
    },
    counts: [{ godownId: 'north', quantity: 5 }, { godownId: 'south', quantity: 3 }, { godownId: '', quantity: 2 }],
  };
  await submit(db, 'save-edit', edit);
  await submit(client(), 'save-edit', edit);
  assert.deepEqual(await balances(client()), [10, 5, 3, 2]);
  const item = await db.doc(itemPath).get({ source: 'server' });
  assert.equal(item.get('name'), 'Updated Rice');
  assert.equal(item.get('openingStock'), 12);
  assert.deepEqual((await movements(db, 'stock_adjustments')).map(({ quantity }) => quantity).sort(), [1, 1, 2, 4]);
});

test('legacy items with only global stock support fractional adjustments without negative rounding residue', async () => {
  const db = client();
  await db.doc(itemPath).set({ name: 'Legacy Rice', type: 'product', openingStock: 0.3, currentStock: 0.3 });
  await submit(db, 'fraction-1', adjust('reduce', 0.1));
  await submit(db, 'fraction-2', adjust('reduce', 0.2));
  assert.deepEqual(await balances(client()), [0, 0, 0, 0]);
});

test('inventory viewers cannot change stock or create receipts and completed receipts are immutable', async () => {
  const viewer = client('sales_user');
  await assert.rejects(submit(viewer, 'viewer-edit', adjust('add', 1)), { code: 'permission-denied' });
  await assert.rejects(submit(client('other_owner'), 'outsider-edit', adjust('add', 1)), { code: 'permission-denied' });
  await submit(client(), 'immutable', adjust('add', 1));
  await assertFails(client().doc(root + '/stock_operations/immutable').delete());
  await assertFails(viewer.doc(root + '/stock_operations/immutable').get());
});

test('a denied movement write rolls back its stock and receipt, then the same request can retry', async () => {
  const denied = rules.replace(
    /match \/stock_adjustments\/\{adjustmentId\} \{[^}]+\}/,
    "match /stock_adjustments/{adjustmentId} { allow read: if hasPermission(businessId, 'inventory', 'view'); }",
  );
  assert.notEqual(denied, rules);
  const restricted = await initializeTestEnvironment({
    projectId: PROJECT_ID, firestore: { ...firestore, rules: denied },
  });
  const action = adjust('reduce', 1);
  const db = client();
  try {
    await assert.rejects(submit(db, 'retry-after-denial', action), { code: 'permission-denied' });
    assert.deepEqual(await balances(client()), [12, 6, 2, 4]);
    assert.equal((await db.doc(root + '/stock_operations/retry-after-denial').get({ source: 'server' })).exists, false);
  } finally {
    const restored = await initializeTestEnvironment({ projectId: PROJECT_ID, firestore: { ...firestore, rules } });
    await Promise.all([restricted.cleanup(), restored.cleanup()]);
  }
  assert.equal((await submit(client(), 'retry-after-denial', action)).applied, true);
  assert.deepEqual(await balances(client()), [11, 6, 2, 3]);
  assert.equal((await movements(db, 'stock_adjustments')).length, 1);
});

test('imports claim normalized identities once, safely replay, and permit reimport after deletion', async () => {
  const { commitImportRow } = await import('../../lib/import/commitRow.ts');
  const db = client();
  const sample = { kind: 'parties', row: { name: 'Import Buyer', phone: '+91 98765 43210', type: 'customer', openingBalance: 7, currentBalance: 7 } };
  const otherName = { ...sample, row: { ...sample.row, name: 'Other Name', phone: '9876543210' } };
  const these = [sample, otherName];
  const outcomes = await Promise.all(these.map((row,index) => commitImportRow(db, 'biz_main', 'contact-'+index, row, [], () => true)));
  assert.deepEqual([...outcomes].sort(), ['duplicate', 'saved']);
  const index = outcomes.indexOf('saved');
  assert.equal(await commitImportRow(db, 'biz_main', 'contact-'+index, these[index], [], () => true), 'saved');
  assert.equal((await db.doc(root+'/parties/import-contact-'+index).get()).get('currentBalance'), 7);
  assert.equal(await commitImportRow(db, 'biz_main', 'contact-same-name', {
    ...sample, row: { ...these[index].row, phone: '8900012345' },
  }, [], () => true), 'duplicate');
  await db.doc(root+'/parties/import-contact-'+index).delete();
  assert.equal(await commitImportRow(db, 'biz_main', 'contact-next', sample, [], () => true), 'saved');
});

test('an invalid claim rolls back the item record and does not block retry of other rows', async () => {
  const { commitImportRow } = await import('../../lib/import/commitRow.ts');
  const owner = client();
  const product = { kind: 'items', row: { name: 'Imported rice', type: 'product', currentStock: 2 } };
  await assert.rejects(commitImportRow(owner, 'biz_main', 'invalid.claim', product, [], () => true), { code: 'permission-denied' });
  assert.equal((await owner.doc(root+'/items/import-invalid.claim').get()).exists, false);
  assert.equal(await commitImportRow(owner, 'biz_main', 'import-ok', product, [], () => true), 'saved');
  assert.equal(await commitImportRow(owner, 'biz_main', 'import-duplicate', {
    ...product, row: { ...product.row, name: '  IMPORTED  RICE ' },
  }, [], () => true), 'duplicate');
  const viewer = client('sales_user');
  await assert.rejects(commitImportRow(viewer, 'biz_main', 'viewer-attempt', product, [], () => true), { code: 'permission-denied' });
});

test('unique barcode claims survive stock operations and release on controlled reassignment', async () => {
  const { commitImportRow } = await import('../../lib/import/commitRow.ts');
  const { updateBarcodeClaim } = await import('../../lib/inventory/barcodes.ts');
  const { doc, runTransaction } = await import('firebase/firestore');
  const owner = client();
  const input = { kind: 'items', row: { type: 'product', name: 'Tube', unit: 'PCS', currentStock: 24, openingStock: 24,
    barcode: '000123', variant: 'Blue', batchNumber: 'LOT-1', alternateUnit: 'BOX', unitsPerAlternate: 12 } };
  const duplicates = await Promise.all([
    commitImportRow(owner, 'biz_main', 'tube', input, [], () => true),
    commitImportRow(client('storekeeper_user'), 'biz_main', 'other-tube', { ...input, row: { ...input.row, variant: 'Red' } }, [], () => true),
  ]);
  assert.deepEqual(duplicates.toSorted(), ['duplicate', 'saved']);
  const id = duplicates[0] === 'saved' ? 'import-tube' : 'import-other-tube';
  const item = owner.doc(`${root}/items/${id}`);
  const claim = owner.doc(`${root}/item_barcodes/000123`);
  assert.equal((await claim.get()).get('itemId'), id);
  await assertFails(owner.doc(`${root}/items/forged`).set(input.row));
  await assertFails(item.update({ barcode: 'DIFFERENT' }));
  await assertFails(claim.delete());
  await assertFails(item.delete());
  await assertFails(client('other_owner').doc(`${root}/item_barcodes/000123`).get());
  await submit(owner, 'box-adjust', { kind: 'adjust', itemId: id, change: { type: 'add', quantity: 12, godownId: 'north' }, reason: 'Stock check' });
  await submit(owner, 'box-transfer', { ...transfer(12), itemId: id });
  assert.deepEqual((await item.get()).get('stockByGodown'), [{ godownId: 'north', quantity: 0 }, { godownId: 'south', quantity: 12 }]);
  assert.equal((await item.get()).get('currentStock'), 36);
  assert.match((await owner.doc(`${root}/stock_transfers/box-transfer`).get()).get('itemName'), /Batch LOT-1/);

  const newCode = '000124';
  const details = { type: 'product', name: 'Tube', unit: 'PCS', barcode: newCode, batchNumber: 'LOT-1',
    variant: (await item.get()).get('variant'), alternateUnit: 'BOX', unitsPerAlternate: 12 };
  await submit(owner, 'change-tube-barcode', { kind: 'edit', itemId: id, details, counts: [] });
  assert.equal((await owner.doc(`${root}/item_barcodes/${newCode}`).get()).get('itemId'), id);
  assert.equal((await claim.get()).exists, false);
  assert.equal(await commitImportRow(owner, 'biz_main', 'new-blue-tube', {
    ...input, row: { ...input.row, batchNumber: 'LOT-2' },
  }, [], () => true), 'saved');
  await runTransaction(owner, async tx => {
    const itemRef = doc(owner, root, 'items', id);
    await updateBarcodeClaim(tx, doc(owner, root), id, newCode, '');
    tx.delete(itemRef);
  });
  assert.equal((await owner.doc(`${root}/item_barcodes/${newCode}`).get()).exists, false);
});
