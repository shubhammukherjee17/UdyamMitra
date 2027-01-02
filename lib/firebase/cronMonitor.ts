import { randomUUID } from 'node:crypto';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { requireCronSecret } from '@/lib/firebase/cronAuth';
import { SaleError, saleErrorResponse } from '@/lib/sales/server';

export async function monitoredJob<T extends { failed: number; backlog?: boolean }>(
  request: Request, name: string, run: (db: ReturnType<typeof getFirestore>) => Promise<T>,
  recoveryOnly = false,
) {
  const started = Date.now();
  const runId = randomUUID();
  try {
    requireCronSecret(request, 'Schedule runner unavailable.');
    // Next also invokes GET for HEAD requests. Never perform work on a probe.
    if (request.method !== 'GET') throw new SaleError(405, 'GET required.');
    const db = getFirestore(getFirebaseAdmin());
    const ref = db.collection('_jobStatus').doc(name);
    const claimed = await db.runTransaction(async tx => {
      const current = await tx.get(ref);
      if (current.get('state') === 'running' && current.get('started') > started - 90_000) {
        throw new SaleError(409, 'Runner already active.');
      }
      // A standby pass must never replace a successful run or race the primary.
      if (recoveryOnly && (!current.exists || current.get('state') === 'ok')) return false;
      tx.set(ref, { state: 'running', started, runId, recoveryOnly }, { merge: true });
      return true;
    });
    if (!claimed) return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    let counts: T | undefined;
    try {
      counts = await run(db);
      return Response.json(counts, { status: counts.failed || counts.backlog ? 503 : 200, headers: { 'Cache-Control': 'no-store' } });
    } finally {
      const finished = Date.now();
      const failed = !counts || counts.failed > 0 || counts.backlog;
      const event = { event: 'scheduled_job', name, runId, state: failed ? 'failed' : 'ok',
        finished, durationMs: finished - started, counts: counts ?? null };
      if (failed) console.error(JSON.stringify(event));
      else console.info(JSON.stringify(event));
      await db.runTransaction(async tx => {
        if ((await tx.get(ref)).get('runId') === runId) {
          tx.update(ref, { ...event, ...(failed ? { lastFailure: finished } : { lastSuccess: finished }) });
        }
      });
    }
  } catch (error) {
    return saleErrorResponse(error, 'Scheduled job ' + name + ' failed', 'Schedule runner unavailable.');
  }
}
