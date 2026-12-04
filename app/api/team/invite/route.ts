import { randomUUID } from 'node:crypto';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FirebaseAdminConfigError, getFirebaseAdmin, isFirebaseCredentialError } from '@/lib/firebase/admin';
import { FIREBASE_ADMIN_MISSING_MESSAGE } from '@/lib/sales/server';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { isSmtpConfigured, resolveBaseUrl, sendTeamInviteEmail } from '@/lib/email/mailer';
import { ROLE_DESCRIPTIONS, TEAM_INVITE_EMAIL, type BusinessRole } from '@/types/team';

export const runtime = 'nodejs';

const requestSchema = z.object({
  businessId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  inviteId: z.string().max(254).regex(TEAM_INVITE_EMAIL),
  mode: z.enum(['send', 'compose']).default('send'),
}).strict();
const cooldownMs = 5 * 60_000;
const ownerWindowMs = 60 * 60_000;
const maxOwnerAttempts = 20;

class InviteError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function POST(request: NextRequest) {
  const token = readBearerToken(request);
  if (!token) return NextResponse.json({ success: false, error: 'Sign in to manage invitations.' }, { status: 401 });

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: 'Invalid invitation request.' }, { status: 400 });

  try {
    const app = getFirebaseAdmin();
    const actor = await verifyRequestToken(app, token);
    if (!actor) throw new InviteError(401, 'Sign in again to manage invitations.');
    const { businessId, inviteId, mode } = parsed.data;
    const db = getFirestore(app);
    const businessRef = db.collection('businesses').doc(businessId);
    const inviteRef = businessRef.collection('invites').doc(inviteId);
    const configured = isSmtpConfigured();
    const smtp = mode === 'send' && configured && actor.email_verified === true;
    const attemptId = randomUUID();
    const quotaRef = db.collection('_teamInviteDelivery').doc(actor.uid);

    const message = await db.runTransaction(async (transaction) => {
      const business = (await transaction.get(businessRef)).data();
      if (!business || business.ownerId !== actor.uid) {
        throw new InviteError(403, 'Only the business owner can manage invitation delivery.');
      }
      const invite = (await transaction.get(inviteRef)).data();
      const now = Date.now();
      const role = invite?.role as BusinessRole | undefined;
      if (!invite || invite.status !== 'pending' || invite.email !== inviteId || invite.invitedBy !== actor.uid
        || !role || role === 'owner' || !Object.hasOwn(ROLE_DESCRIPTIONS, role)
        || !(invite.expiresAtUtc instanceof Timestamp) || invite.expiresAtUtc.toMillis() <= now) {
        throw new InviteError(409, 'This invitation is unavailable. Cancel and reissue it if needed.');
      }
      if (smtp) {
        if (invite.deliveryAttemptAt instanceof Timestamp && invite.deliveryAttemptAt.toMillis() > now - cooldownMs) {
          throw new InviteError(429, 'An invitation email was recently requested. Try again in five minutes.');
        }
        const quota = (await transaction.get(quotaRef)).data();
        const withinWindow = quota?.startedAt instanceof Timestamp && quota.startedAt.toMillis() > now - ownerWindowMs;
        const attempts = withinWindow && typeof quota?.attempts === 'number' ? quota.attempts : 0;
        if (attempts >= maxOwnerAttempts) throw new InviteError(429, 'Hourly invitation email limit reached.');
        transaction.set(quotaRef, {
          attempts: attempts + 1,
          startedAt: withinWindow ? quota?.startedAt : Timestamp.fromMillis(now),
        });
        transaction.update(inviteRef, { deliveryAttemptAt: Timestamp.fromMillis(now), deliveryAttemptId: attemptId });
      }
      const clean = (value: unknown, fallback: string) => typeof value === 'string'
        ? value.replace(/[\r\n\u0000-\u001f]/g, ' ').trim().slice(0, 120) || fallback : fallback;
      return {
        to: invite.email as string,
        businessName: clean(business.name, 'Your workspace'),
        inviterName: clean(actor.name, 'The business owner'),
        roleTitle: ROLE_DESCRIPTIONS[role].title,
      };
    });

    const appUrl = resolveBaseUrl();
    const loginUrl = `${appUrl}/login?team=1`;
    const query = new URLSearchParams({
      view: 'cm', fs: '1', to: message.to,
      su: `Invitation to join ${message.businessName} on UdyamMitra`,
      body: `${message.inviterName} invited you to join ${message.businessName} as ${message.roleTitle}.\n\nSign in with your verified invited email at ${loginUrl}.`,
    });
    const gmailComposeUrl = `https://mail.google.com/mail/?${query}`;
    const links = { gmailComposeUrl, loginUrl };
    if (!smtp) return NextResponse.json({
      ...links, success: false, configured,
      ...(mode === 'send' && configured && !actor.email_verified
        ? { error: 'Verify your owner email to send automatically, or open Gmail to send manually.' }
        : {}),
    });

    const result = await sendTeamInviteEmail(message).catch(() => ({ success: false }));
    if (result.success) return NextResponse.json({ ...links, success: true, configured: true });

    // Clear only this attempt so a later request keeps its own cooldown.
    await db.runTransaction(async (transaction) => {
      const latest = await transaction.get(inviteRef);
      if (latest.data()?.deliveryAttemptId === attemptId) {
        transaction.update(inviteRef, { deliveryAttemptAt: FieldValue.delete(), deliveryAttemptId: FieldValue.delete() });
      }
    }).catch(() => console.warn('Could not clear failed invitation delivery reservation.'));
    return NextResponse.json({ ...links, success: false, configured: true, error: 'Email delivery failed. You can retry or open Gmail.' }, { status: 502 });
  } catch (error: unknown) {
    if (error instanceof InviteError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    if (error instanceof FirebaseAdminConfigError || isFirebaseCredentialError(error)) {
      console.error('Invitation service credentials unavailable:', error instanceof Error ? error.message : error);
      return NextResponse.json(
        { success: false, error: error instanceof FirebaseAdminConfigError ? error.message : FIREBASE_ADMIN_MISSING_MESSAGE },
        { status: 503 },
      );
    }
    console.error('Invitation service unavailable', (error as { code?: string })?.code);
    return NextResponse.json({ success: false, error: 'Invitation delivery is unavailable.' }, { status: 503 });
  }
}
