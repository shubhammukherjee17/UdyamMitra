import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { listApprovals, manageApproval } from '@/lib/approvals/manage';
import { approvalRequest, workspaceId } from '@/lib/approvals/request';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';

async function session(request: Request) {
  const token = readBearerToken(request);
  if (!token) throw new SaleError(401, 'Sign in to access approvals.');
  const app = getFirebaseAdmin();
  const user = await verifyRequestToken(app, token);
  if (!user) throw new SaleError(401, 'Sign in again to access approvals.');
  return { db: getFirestore(app), uid: user.uid };
}

export async function GET(request: Request) {
  try {
    const { db, uid } = await session(request);
    const params = new URL(request.url).searchParams;
    const business = workspaceId.safeParse(params.get('businessId'));
    const tab = params.get('tab') ?? 'requests';
    const after = params.get('after');
    if (!business.success || (tab !== 'requests' && tab !== 'audit' && tab !== 'pending' && tab !== 'summary') ||
      (after !== null && !workspaceId.safeParse(after).success)) throw new SaleError(400, 'Check the approval filters.');
    return Response.json(await listApprovals(db, business.data, uid, tab, after), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return saleErrorResponse(error, 'Approvals lookup failed:', 'Could not load approvals. Try again.');
  }
}

export async function POST(request: Request) {
  try {
    const { db, uid } = await session(request);
    const parsed = approvalRequest.safeParse(await readSalesBody(request, 72 * 1024));
    if (!parsed.success) throw new SaleError(400,
      parsed.error.issues.find(issue => issue.path[0] === 'note')?.message ?? 'Check the approval fields.');
    return Response.json(await manageApproval(db, uid, parsed.data));
  } catch (error) {
    return saleErrorResponse(error, 'Approval request failed:', 'Could not update approval. Try again.');
  }
}
