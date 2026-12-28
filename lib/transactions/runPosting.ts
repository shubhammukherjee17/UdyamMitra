import type { Firestore, Transaction } from 'firebase-admin/firestore';

export class PostingBusy extends Error {
  constructor() {
    super('Too many simultaneous updates. Retry with the same request ID.');
  }
}

type Contention = { workspace: string; keys: string[] };
type Waiter = { keys: string[]; start: () => void };
type Lane = { active: Set<string>; pending: Waiter[] };
const lanes = new WeakMap<Firestore, Map<string, Lane>>();

// Only coordinate requests on this instance. Firestore remains authoritative for
// other instances, old stock allocations, approval flows and scheduled writers.
function drain(lane: Lane) {
  const reserved = new Set(lane.active);
  for (const entry of lane.pending.slice()) {
    const blocked = entry.keys.some(key => reserved.has(key));
    // Prevent later requests from starving a multi-item invoice.
    for (const key of entry.keys) reserved.add(key);
    if (!blocked) entry.start();
  }
}

async function acquire(db: Firestore, { workspace, keys }: Contention) {
  let workspaces = lanes.get(db);
  if (!workspaces) {
    workspaces = new Map();
    lanes.set(db, workspaces);
  }
  const lane: Lane = workspaces.get(workspace) ?? { active: new Set(), pending: [] };
  if (lane.pending.length >= 64) throw new PostingBusy();
  workspaces.set(workspace, lane);
  const resources = [...new Set(keys)];
  await new Promise<void>((resolve, reject) => {
    const entry = { keys: resources, start() {
      clearTimeout(timer);
      lane.pending.splice(lane.pending.indexOf(entry), 1);
      for (const key of resources) lane.active.add(key);
      resolve();
    } };
    const timer = setTimeout(() => {
      lane.pending.splice(lane.pending.indexOf(entry), 1);
      reject(new PostingBusy());
      drain(lane);
    }, 8000);
    lane.pending.push(entry);
    drain(lane);
  });
  return () => {
    for (const key of resources) lane.active.delete(key);
    if (!lane.pending.length && !lane.active.size) workspaces.delete(workspace);
    else drain(lane);
  };
}

// Firestore retries ABORTED internally. A competing write can instead close
// a transaction during a read (code 3). Only replay this specific failure,
// once, with fresh reads. Callbacks must keep all effects inside the transaction.
export async function runPosting<T>(db: Firestore, write: (tx: Transaction) => Promise<T>, contention?: Contention) {
  const release = contention?.keys.length ? await acquire(db, contention) : undefined;
  try {
    return await db.runTransaction(write);
  } catch (error) {
    const failure = error as { code?: number; details?: string };
    if (failure?.code !== 3 || failure.details !== 'Transaction is invalid or closed.') throw error;
    return await db.runTransaction(write);
  } finally {
    release?.();
  }
}
