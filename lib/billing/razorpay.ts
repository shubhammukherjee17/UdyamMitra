import { createHash, randomUUID } from 'node:crypto';
import type { Firestore, DocumentReference } from 'firebase-admin/firestore';
import { z } from 'zod';
import { plans, finished, type Plan, type Subscription } from '@/lib/billing/plans';

export class BillingError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export function gateway() {
  const key = process.env.RAZORPAY_TEST_KEY_ID?.trim();
  const secret = process.env.RAZORPAY_TEST_KEY_SECRET?.trim();
  if (!key || !/^rzp_test_[a-zA-Z0-9]+$/.test(key) || !secret) return;
  const merchant = createHash('sha256').update(key).digest('hex').slice(0, 20);
  const call = async (path: string, body?: object) => {
    const response = await fetch('https://api.razorpay.com/v1/' + path, {
      method: body ? 'POST' : 'GET', cache: 'no-store', redirect: 'error',
      headers: { Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'), 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new BillingError(502, 'Razorpay could not complete this test. Check subscription status before retrying.');
    return await response.json() as unknown;
  };
  return { merchant, call };
}
type Gateway = NonNullable<ReturnType<typeof gateway>>;
const entity = z.object({
  id: z.string().regex(/^sub_[A-Za-z0-9]+$/), plan_id: z.string(), total_count: z.number(),
  quantity: z.literal(1), paid_count: z.number().int().nonnegative(), charge_at: z.number().nullable().optional(),
  status: z.enum(['created', 'authenticated', 'active', 'pending', 'halted', 'paused', 'cancelled', 'completed', 'expired']),
  short_url: z.string().nullable().optional(),
});
type Stored = Subscription & { planId: string; merchant: string; created: number };

function verified(raw: unknown, expected: Pick<Stored, 'plan' | 'planId'> & { id?: string }): Subscription {
  const data = entity.parse(raw);
  if ((expected.id && data.id !== expected.id) || data.plan_id !== expected.planId ||
    data.total_count !== plans[expected.plan].cycles) throw new Error('Subscription mismatch');
  const info: Subscription = { plan: expected.plan, id: data.id, status: data.status, paid: data.paid_count, next: data.charge_at ?? null };
  if (data.status === 'created' && data.short_url) {
    const url = new URL(data.short_url);
    if (url.origin !== 'https://rzp.io' || url.username || url.password) throw new Error('Invalid checkout host');
    info.url = url.href;
  }
  return info;
}

// No payment calls run inside retried Firestore transactions. Leases serialize
// concurrent checkouts and expire if a function crashes or loses its response.
async function exclusive<T, D extends object>(db: Firestore, ref: DocumentReference, run: (prior?: D) => Promise<{ value: T; data: D }>) {
  const token = randomUUID();
  const prior = await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    if (doc.get('until') > Date.now()) throw new BillingError(409, 'Checkout is updating. Try again shortly.');
    tx.set(ref, { token, until: Date.now() + 45000 }, { merge: true });
    return doc.get('record') as D | undefined;
  });
  let result: { value: T; data: D } | undefined;
  try { result = await run(prior); }
  finally {
    await db.runTransaction(async tx => {
      if ((await tx.get(ref)).get('token') !== token) throw new BillingError(409, 'Refresh subscription status.');
      tx.set(ref, { until: 0, ...(result ? { record: result.data } : {}) }, { merge: true });
    });
  }
  return result.value;
}

async function planId(db: Firestore, api: Gateway, plan: Plan) {
  const { amount, period, name } = plans[plan];
  const ref = db.collection('_razorpayTestPlans').doc(api.merchant + '-' + plan + '-' + amount);
  const cached = (await ref.get()).get('record.planId');
  if (cached) return String(cached);
  return exclusive<string, { planId: string }>(db, ref, async prior => {
    if (prior?.planId) return { value: prior.planId, data: prior };
    const created = await api.call('plans', { period, interval: 1, item: { name: 'UdyamMitra ' + name, amount, currency: 'INR' } });
    const result = z.object({ id: z.string().regex(/^plan_[A-Za-z0-9]+$/), period: z.literal(period), interval: z.literal(1),
      item: z.object({ currency: z.literal('INR'), amount: z.literal(amount) }) }).parse(created);
    return { value: result.id, data: { planId: result.id } };
  });
}

export type Command = { action: 'create'; plan: Plan } | { action: 'cancel'; id: string } | { action: 'refresh' };
export async function billing(db: Firestore, api: Gateway, businessId: string, command: Command) {
  const ref = db.collection('_razorpayTestSubscriptions').doc(businessId);
  if (command.action === 'refresh' && !(await ref.get()).get('record.id')) return null;
  return exclusive<Subscription, Stored>(db, ref, async prior => {
    if (prior && prior.merchant !== api.merchant) throw new BillingError(409, 'Test merchant changed. Contact support.');
    if (prior && (command.action !== 'create' || !finished.includes(prior.status))) {
      const path = 'subscriptions/' + prior.id;
      if (command.action === 'cancel' && command.id !== prior.id) throw new BillingError(409, 'Subscription changed. Refresh first.');
      const raw = command.action === 'cancel' && !finished.includes(prior.status)
        ? await api.call(path + '/cancel', { cancel_at_cycle_end: false }) : await api.call(path);
      const value = verified(raw, prior);
      return { value, data: { ...value, merchant: api.merchant, created: prior.created, planId: prior.planId } };
    }
    if (command.action !== 'create') throw new BillingError(404, 'Test subscription not found.');
    if (prior && prior.created > Date.now() - 30000) throw new BillingError(429, 'Wait 30 seconds before creating another test.');
    const plan = command.plan;
    const id = await planId(db, api, plan);
    const raw = await api.call('subscriptions', { plan_id: id, total_count: plans[plan].cycles, quantity: 1,
      customer_notify: true, expire_by: Math.floor(Date.now() / 1000) + 3600 });
    const value = verified(raw, { plan, planId: id });
    return { value, data: { ...value, planId: id, merchant: api.merchant, created: Date.now() } };
  });
}
