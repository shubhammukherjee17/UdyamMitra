import type { Query, QueryDocumentSnapshot } from 'firebase-admin/firestore';

// Claim work only when a worker is free. Wait for in-flight writes even if a job fails.
export async function runWindow<T>(jobs: readonly T[], workers: number, deadline: number,
  visit: (job: T) => Promise<void>, failed: () => void) {
  let next = 0;
  async function worker() {
    while (next < jobs.length && Date.now() < deadline) {
      const job = jobs[next++];
      try { await visit(job); } catch { failed(); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(workers, jobs.length) }, worker));
  return next;
}

// Use a snapshot cursor so updates to the sort field cannot invalidate the next page.
// A partial page or expired budget must never be reported as a successful drain.
export async function drainDue(query: Query, workers: number, deadline: number,
  visit: (job: QueryDocumentSnapshot) => Promise<void>, failed: () => void) {
  const limit = workers * 4;
  let cursor: QueryDocumentSnapshot | undefined;
  while (Date.now() < deadline) {
    const page = await (cursor ? query.startAfter(cursor) : query).limit(limit).get();
    const started = await runWindow(page.docs, workers, deadline, visit, failed);
    if (started < page.size) return true;
    if (page.size < limit) return false;
    cursor = page.docs[page.size - 1];
  }
  return !(await (cursor ? query.startAfter(cursor) : query).limit(1).get()).empty;
}
