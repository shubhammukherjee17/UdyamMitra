import { createHmac, timingSafeEqual } from 'node:crypto';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { gateway, billing } from '@/lib/billing/razorpay';

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_TEST_WEBHOOK_SECRET?.trim();
  const signature = request.headers.get('x-razorpay-signature') ?? '';
  if (!/^[0-9a-f]{64}$/i.test(signature)) return new Response(null, { status: 401 });
  const api = gateway();
  if (!secret || !api) return new Response(null, { status: 503 });
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 131072) { await reader.cancel(); return new Response(null, { status: 413 }); }
    chunks.push(value);
  }
  const raw = Buffer.concat(chunks);
  const digest = createHmac('sha256', secret).update(raw).digest();
  if (!timingSafeEqual(digest, Buffer.from(signature, 'hex'))) return new Response(null, { status: 401 });
  let event;
  try { event = JSON.parse(raw.toString('utf8')); }
  catch { return new Response(null, { status: 400 }); }
  const id = event?.payload?.subscription?.entity?.id;
  if (typeof id !== 'string' || !/^sub_[A-Za-z0-9]+$/.test(id)) return new Response(null, { status: 204 });
  try {
    const db = getFirestore(getFirebaseAdmin());
    const docs = await db.collection('_razorpayTestSubscriptions').where('record.id', '==', id).limit(1).get();
    // Re-fetch current state so duplicate or delayed events cannot grant access or roll state back.
    if (!docs.empty) await billing(db, api, docs.docs[0].id, { action: 'refresh' });
    return new Response(null, { status: 204 });
  } catch { return new Response(null, { status: 503 }); }
}
