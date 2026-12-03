import { getFirestore } from 'firebase-admin/firestore';
import { clinicBillRequest } from '@/lib/clinic/bill';
import { postClinicBill } from '@/lib/clinic/postBill';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError } from '@/lib/sales/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to post a clinic bill.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to post a clinic bill.');
    const input = clinicBillRequest.safeParse(await readSalesBody(request, 64 * 1024));
    if (!input.success) throw new SaleError(400, 'Check the patient, date, and bill line values.');
    return Response.json(await postClinicBill(getFirestore(app), user, input.data));
  } catch (error) {
    if (error instanceof SaleError) return Response.json({ error: error.message }, { status: error.status });
    console.error('Clinic bill transaction failed:', (error as { code?: unknown })?.code ?? 'unknown');
    return Response.json({ error: 'Could not confirm the bill. Retry this form to check whether it was saved.' }, { status: 503 });
  }
}
