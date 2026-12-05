import { getFirestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';
import { getAccountantExports, getAccountantWorkbook, manageAccountantExports } from '@/lib/workspace/accountantExports';
import { createWorkspaceBackup, restoreWorkspaceBackup } from '@/lib/workspace/backup';
import { verifyWorkspaceBackup } from '@/lib/workspace/backupCodec';
import { archiveLimit, exportPeriod, exportRequest, workspaceExportId } from '@/lib/workspace/exportModel';
import { receiptBucket } from '@/lib/expenses/receiptStorage';

export const runtime = 'nodejs';
export const maxDuration = 60;
const noStore = { 'Cache-Control': 'private, no-store' };

async function session(request: Request) {
  const token = readBearerToken(request);
  if (!token) throw new SaleError(401, 'Sign in to manage workspace data.');
  const app = getFirebaseAdmin();
  const user = await verifyRequestToken(app, token);
  if (!user) throw new SaleError(401, 'Sign in again to manage workspace data.');
  return { db: getFirestore(app), uid: user.uid, bucket: () => receiptBucket(app) };
}

function download(data: Buffer, filename: string, contentType: string) {
  return new Response(new Uint8Array(data), { headers: {
    ...noStore, 'Content-Type': contentType, 'Content-Disposition': `attachment; filename="${filename}"`,
  } });
}

export async function GET(request: Request) {
  try {
    const { db, uid, bucket } = await session(request);
    const params = new URL(request.url).searchParams;
    const id = workspaceExportId.safeParse(params.get('businessId'));
    if (!id.success) throw new SaleError(400, 'Choose a workspace.');
    const workspace = db.collection('businesses').doc(id.data);
    const action = params.get('action');
    if (action === 'backup') {
      return download(await createWorkspaceBackup(workspace, uid, bucket),
        `udyammitra-${workspace.id}-backup.json`, 'application/json');
    }
    if (action === 'workbook') {
      const period = exportPeriod.safeParse(params.get('period'));
      if (!period.success) throw new SaleError(400, 'Choose an export month.');
      return download(await getAccountantWorkbook(workspace, uid, period.data),
        `accountant-${period.data}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    }
    if (action !== null) throw new SaleError(400, 'Unknown workspace data action.');
    return Response.json(await getAccountantExports(workspace, uid), { headers: noStore });
  } catch (error) {
    return saleErrorResponse(error, 'Workspace data lookup failed:', 'Could not retrieve workspace data. Try again.');
  }
}

export async function POST(request: Request) {
  try {
    const { db, uid, bucket } = await session(request);
    const params = new URL(request.url).searchParams;
    if (params.get('action') === 'restore') {
      const requestId = z.uuid().safeParse(params.get('requestId'));
      if (!requestId.success) throw new SaleError(400, 'The restore request ID is invalid.');
      const archive = verifyWorkspaceBackup(await readSalesBody(request, archiveLimit));
      return Response.json(await restoreWorkspaceBackup(db, uid, requestId.data, archive, bucket), { headers: noStore });
    }
    const input = exportRequest.safeParse(await readSalesBody(request, 4096));
    if (!input.success) throw new SaleError(400, input.error.issues[0]?.message ?? 'Check the export settings.');
    return Response.json(await manageAccountantExports(db, uid, input.data), { headers: noStore });
  } catch (error) {
    return saleErrorResponse(error, 'Workspace data action failed:', 'Could not complete the workspace data request. Try again.');
  }
}
