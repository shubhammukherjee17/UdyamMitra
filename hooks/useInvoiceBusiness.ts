import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getDocument } from '@/lib/firebase/firestore';
import type { Business } from '@/types';

export function useInvoiceBusiness() {
  const { businessId } = useAuth();
  const [result, setResult] = useState<{ id: string; business: Business | null }>();
  useEffect(() => {
    if (!businessId) return;
    let current = true;
    void getDocument<Business>('businesses', businessId).then(
      business => { if (current) setResult({ id: businessId, business }); },
      () => { if (current) setResult({ id: businessId, business: null }); },
    );
    return () => { current = false; };
  }, [businessId]);
  const match = result?.id === businessId ? result : undefined;
  return { business: match?.business ?? null, loadingBusiness: !match };
}
