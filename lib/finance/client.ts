import { auth } from '@/lib/firebase/config';

export async function financialRequest(businessId: string, fields: Record<string, unknown>) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to review financial history.');
  const response = await fetch('/api/finance', {
    method: 'POST', body: JSON.stringify({ businessId, ...fields }),
    headers: { Authorization: 'Bearer ' + await user.getIdToken(), 'Content-Type': 'application/json' },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Refresh and verify the latest history.');
  return data;
}
