import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { command, requireRecentLogin, state, updatePrivacy } from '@/lib/account/privacy';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to manage your account.');
    const app = getFirebaseAdmin();
    const actor = await verifyRequestToken(app, token);
    if (!actor) throw new SaleError(401, 'Sign in again.');
    const parsed = command.safeParse(await readSalesBody(request, 1024));
    if (!parsed.success) throw new SaleError(400, 'Check the account action and confirmation.');
    const input = parsed.data;
    const db = getFirestore(app);
    const uid = actor.uid;
    const ref = db.collection('_accountPrivacy').doc(uid);
    if (input.action === 'status') return Response.json(state((await ref.get()).data()), { headers });
    requireRecentLogin(actor.auth_time);
    if (input.action === 'revoke') {
      await getAuth(app).revokeRefreshTokens(uid);
      return Response.json({ revoked: true }, { headers });
    }
    if (input.action === 'export') {
      const [user, [profile, privacy]] = await Promise.all([
        getAuth(app).getUser(uid), db.getAll(db.collection('users').doc(uid), ref),
      ]);
      // Never serialize the Admin user record, credentials or shared business documents.
      const text = (field: string) => typeof profile.get(field) === 'string' ? profile.get(field) : null;
      return Response.json({
        exportedAt: new Date().toISOString(),
        account: { uid, email: user.email, verified: user.emailVerified, displayName: user.displayName,
          created: user.metadata.creationTime, lastSignIn: user.metadata.lastSignInTime,
          signInMethods: user.providerData.map(p => p.providerId) },
        profile: { name: text('name'), phone: text('phone'), email: text('email') },
        privacy: state(privacy.data()),
      }, { headers: { ...headers, 'Content-Disposition': 'attachment; filename="my-account.json"' } });
    }
    return Response.json(await updatePrivacy(db, uid, input), { headers });
  } catch (error) {
    return saleErrorResponse(error, 'Account action failed', 'Could not complete this action. Refresh and check your status.');
  }
}
