import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { requireCronSecret } from '@/lib/firebase/cronAuth';
import { runAccountantQueue } from '@/lib/workspace/accountantExports';
import { saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    requireCronSecret(request, 'The accountant export runner is unavailable.');
    return Response.json(await runAccountantQueue(getFirestore(getFirebaseAdmin())));
  } catch (error) {
    return saleErrorResponse(error, 'Accountant export runner failed:', 'Could not run the accountant export queue.');
  }
}
