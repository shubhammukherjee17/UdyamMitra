import { getFirestore } from 'firebase-admin/firestore';
import { receiptMaxBytes, receiptTarget, validateReceipt } from '@/lib/expenses/receipt';
import { receiptBucket } from '@/lib/expenses/receiptStorage';
import { downloadExpenseReceipt, removeExpenseReceipt, uploadExpenseReceipt } from '@/lib/expenses/saveReceipt';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { SaleError, saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';
export const maxDuration = 30;

async function readBytes(request: Request) {
  if (Number(request.headers.get('content-length')) > receiptMaxBytes) throw new SaleError(413, 'Choose a receipt up to 4 MB.');
  const reader = request.body?.getReader();
  if (!reader) throw new SaleError(400, 'Choose a receipt file.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > receiptMaxBytes) {
        void reader.cancel().catch(() => {});
        throw new SaleError(413, 'Choose a receipt up to 4 MB.');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally {
    reader.releaseLock();
  }
}

async function handle(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to access expense receipts.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to access expense receipts.');
    if (request.method === 'PUT' && process.env.NEXT_PUBLIC_RECEIPT_UPLOADS_ENABLED === 'false') {
      throw new SaleError(503, 'Receipt uploads are currently unavailable.');
    }
    const target = receiptTarget.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!target.success || (request.method !== 'PUT' && !target.data.receiptId)) {
      throw new SaleError(400, 'Choose a valid expense and receipt.');
    }
    const db = getFirestore(app);
    const bucket = receiptBucket(app);
    if (request.method === 'PUT') {
      const bytes = await readBytes(request);
      let metadata;
      try {
        const name = decodeURIComponent(request.headers.get('X-Receipt-Name') ?? '');
        metadata = validateReceipt(bytes, name, request.headers.get('content-type') ?? '');
      } catch (error) {
        throw new SaleError(400, error instanceof URIError ? 'Choose a valid receipt filename.' : (error as Error).message);
      }
      return Response.json({ receipt: await uploadExpenseReceipt(db, bucket, user.uid, target.data, metadata, bytes) });
    }
    if (request.method === 'DELETE') {
      await removeExpenseReceipt(db, bucket, user.uid, target.data);
      return Response.json({ receipt: null });
    }
    const { attachment, bytes } = await downloadExpenseReceipt(db, bucket, user.uid, target.data);
    const filename = encodeURIComponent(attachment.name).replace(/['()*]/g, character => '%' + character.charCodeAt(0).toString(16));
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': attachment.contentType,
        'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return saleErrorResponse(error, 'Expense receipt request failed:', 'Could not complete the receipt request. Try again.');
  }
}

export { handle as GET, handle as PUT, handle as DELETE };
