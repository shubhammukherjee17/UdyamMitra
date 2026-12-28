import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { z } from 'zod';
import { FirebaseAdminConfigError, getFirebaseAdmin, isFirebaseCredentialError } from '@/lib/firebase/admin';
import { FIREBASE_ADMIN_MISSING_MESSAGE } from '@/lib/sales/server';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { hasPermissionLevel, type ModulePermissions } from '@/types/team';

const minuteMs = 60_000;
const maxRequestsPerMinute = 24;
const routes = {
  chat: { bytes: 96 * 1024, limit: 12 },
  tax: { bytes: 48 * 1024, limit: 8 },
  extract: { bytes: 16 * 1024, limit: 8 },
  insights: { bytes: 64 * 1024, limit: 4 },
  vision: { bytes: 4 * 1024 * 1024, limit: 4 },
};

export const aiBusinessId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const aiMessage = z.string().trim().min(1).max(4_000);
export const aiHistory = z.array(z.object({
  role: z.enum(['model', 'user']),
  parts: z.array(z.object({ text: z.string().max(6_000) })).length(1),
}));

type AiRoute = keyof typeof routes;
type Access = { module: keyof ModulePermissions; level: 'view' | 'edit' };
const toolAccess: Access = { module: 'aiTools', level: 'view' };

export class AiRequestError extends Error {
  readonly status: number;
  readonly retryAfter?: number;

  constructor(status: number, message: string, retryAfter?: number) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }

  toResponse() {
    return Response.json({ error: this.message }, {
      status: this.status,
      headers: this.retryAfter ? { 'Retry-After': String(this.retryAfter) } : undefined,
    });
  }
}

async function boundedJson(request: Request, maxBytes: number): Promise<unknown> {
  const oversized = () => new AiRequestError(413, 'This AI request exceeds the size limit.');
  if (Number(request.headers.get('content-length')) > maxBytes) throw oversized();
  const reader = request.body?.getReader();
  if (!reader) throw new AiRequestError(400, 'A JSON request body is required.');

  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        throw oversized();
      }
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes)));
  } catch (error) {
    if (error instanceof AiRequestError) throw error;
    throw new AiRequestError(400, 'Invalid JSON request body.');
  } finally {
    reader.releaseLock();
  }
}

export async function requireAiRequest<T extends { businessId: string }>(
  request: Request,
  route: AiRoute,
  schema: z.ZodType<T>,
  accessFor: (input: T) => Access = () => toolAccess,
): Promise<T> {
  const token = readBearerToken(request);
  if (!token) throw new AiRequestError(401, 'Sign in to use workspace AI.');

  const policy = routes[route];
  let app, actor;
  try {
    app = getFirebaseAdmin();
    actor = await verifyRequestToken(app, token);
  } catch (error) {
    if (error instanceof FirebaseAdminConfigError || isFirebaseCredentialError(error)) {
      console.error('Workspace AI credentials unavailable.');
      throw new AiRequestError(503, FIREBASE_ADMIN_MISSING_MESSAGE);
    }
    throw error;
  }
  if (!actor) throw new AiRequestError(401, 'Sign in again to use workspace AI.');
  const parsed = schema.safeParse(await boundedJson(request, policy.bytes));
  if (!parsed.success) throw new AiRequestError(400, 'Invalid AI request. Check the input length and format.');

  const db = getFirestore(app);
  const business = db.collection('businesses').doc(parsed.data.businessId);
  const quota = db.collection('_aiRequestLimits').doc(actor.uid);
  const access = accessFor(parsed.data);

  await db.runTransaction(async (transaction) => {
    const workspace = await transaction.get(business);
    if (!workspace.exists) throw new AiRequestError(403, 'You do not have access to this workspace AI feature.');
    if (workspace.get('ownerId') !== actor.uid) {
      const member = (await transaction.get(business.collection('members').doc(actor.uid))).data();
      if (!member || (member.status !== undefined && member.status !== 'active') ||
        !hasPermissionLevel(member.permissions, null, access.module, access.level)) {
        throw new AiRequestError(403, 'You do not have access to this workspace AI feature.');
      }
    }

    const now = Date.now();
    const [privacy, usage] = await transaction.getAll(db.collection('_accountPrivacy').doc(actor.uid), quota);
    if (privacy.get('cloud') === false || privacy.get('deletion')) {
      throw new AiRequestError(403, 'Cloud AI is paused. Review Account & privacy to manage access.');
    }
    const previous = usage.data();
    const resetAt = previous?.resetAt instanceof Timestamp ? previous.resetAt.toMillis() : 0;
    const active = resetAt > now;
    const counts = active ? previous?.counts : undefined;
    const routeCount = counts?.[route] ?? 0;
    const total = active ? previous?.total ?? 0 : 0;
    if (routeCount >= policy.limit || total >= maxRequestsPerMinute) {
      throw new AiRequestError(429, 'AI request limit reached. Please try again shortly.', Math.ceil((resetAt - now) / 1000));
    }
    transaction.set(quota, {
      resetAt: Timestamp.fromMillis(active ? resetAt : now + minuteMs),
      counts: { ...counts, [route]: routeCount + 1 },
      total: total + 1,
    });
  });
  return parsed.data;
}
