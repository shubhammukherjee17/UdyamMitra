import { getFirestore } from 'firebase-admin/firestore';
import { clinicOperationRequest } from '@/lib/clinic/operations';
import { postClinicOperation } from '@/lib/clinic/postOperation';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError } from '@/lib/sales/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to save a clinic record.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to save this clinic record.');
    const input = clinicOperationRequest.safeParse(await readSalesBody(request, 64 * 1024));
    if (!input.success) throw new SaleError(400, 'Check the required fields, dates, quantities and amounts.');
    return Response.json(await postClinicOperation(getFirestore(app), user, input.data));
  } catch (error) {
    if (error instanceof SaleError) return Response.json({ error: error.message }, { status: error.status });
    console.error('Clinic operation failed:', (error as { code?: unknown })?.code ?? 'unknown');
    return Response.json({ error: 'Could not confirm the clinic save. Retry this form with the same details.' }, { status: 503 });
  }
}
