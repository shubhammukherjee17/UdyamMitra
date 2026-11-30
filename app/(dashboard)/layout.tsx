'use client';

import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useTransactionStore } from '@/store/useTransactionStore';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ChatAssistant } from '@/components/ai/ChatAssistant';
import { useSystemNotifications } from '@/hooks/useSystemNotifications';
import { PermissionGuard } from '@/components/auth/PermissionGuard';
import { getTransactionReadScope } from '@/lib/transactions/access';

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { businessId, user, loading, isOwner, checkPermission } = useAuth();
  const setBusinessIdMaster = useMasterDataStore((state) => state.setBusinessId);
  const currentAccess = useTransactionStore((state) => state.access);
  const setTransactionAccess = useTransactionStore((state) => state.setAccess);
  const userId = user?.uid;
  const readScope = getTransactionReadScope(isOwner, checkPermission('sales'), checkPermission('purchases'));
  const transactionAccess = useMemo(
    () => !loading && userId && businessId && readScope ? { businessId, scope: readScope } : null,
    [loading, userId, businessId, readScope],
  );
  
  // Request notification permissions on dashboard load
  useSystemNotifications();

  useEffect(() => {
    setBusinessIdMaster(businessId);
  }, [businessId, setBusinessIdMaster]);

  useLayoutEffect(() => {
    setTransactionAccess(transactionAccess);
    return () => setTransactionAccess(null);
  }, [setTransactionAccess, transactionAccess]);

  if (currentAccess !== transactionAccess) return null;

  return (
    <>
      <DashboardLayout>
        <PermissionGuard>{children}</PermissionGuard>
      </DashboardLayout>
      <ChatAssistant />
    </>
  );
}
