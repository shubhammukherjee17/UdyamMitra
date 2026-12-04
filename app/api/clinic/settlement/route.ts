import { getFirestore } from 'firebase-admin/firestore';
import { postClinicSettlement } from '@/lib/clinic/postSettlement';
import { clinicSettlementRequest } from '@/lib/clinic/settlement';
import { getFirebaseAdmin } from '@/lib/firebase/admin';
import { readBearerToken, verifyRequestToken } from '@/lib/firebase/requestAuth';
import { readSalesBody, SaleError, saleErrorResponse } from '@/lib/sales/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const token = readBearerToken(request);
    if (!token) throw new SaleError(401, 'Sign in to change a clinic bill.');
    const app = getFirebaseAdmin();
    const user = await verifyRequestToken(app, token);
    if (!user) throw new SaleError(401, 'Sign in again to change a clinic bill.');
    const input = clinicSettlementRequest.safeParse(await readSalesBody(request, 8 * 1024));
    if (!input.success) throw new SaleError(400, 'Check the amount, payment method, or reason.');
    return Response.json(await postClinicSettlement(getFirestore(app), user, input.data));
  } catch (error) {
    return saleErrorResponse(
      error,
      'Clinic settlement transaction failed:',
      'Could not confirm the settlement. Retry this form with the same details.',
    );
  }
}
