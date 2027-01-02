'use client';

import { useLayoutEffect, useMemo } from 'react';
import { usePathname } from 'next/navigation';
import { BriefingProvider } from '@/components/dashboard/BriefingProvider';
import { useAuth } from '@/hooks/useAuth';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useTransactionStore } from '@/store/useTransactionStore';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ChatAssistant } from '@/components/ai/ChatAssistant';
import { PermissionGuard } from '@/components/auth/PermissionGuard';
import { getTransactionReadScope } from '@/lib/transactions/access';
import { workspaceRevision } from '@/lib/workspace/revision';
import { useBankStore } from '@/store/useBankStore';
import { useClinicStore } from '@/store/useClinicStore';
import { useExpenseStore } from '@/store/useExpenseStore';
import { useNotificationStore } from '@/store/useNotificationStore';
import { useReportStore } from '@/store/useReportStore';

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { businessId, user, loading, isOwner, isClinic, activeBusinessRole, activePermissions, checkPermission } = useAuth();
  const currentAccess = useTransactionStore((state) => state.access);
  const setTransactionAccess = useTransactionStore((state) => state.setAccess);
  const userId = user?.uid;
  const readScope = getTransactionReadScope(isOwner, checkPermission('sales'), checkPermission('purchases'));
  const workspaceKey = JSON.stringify([userId, businessId, activeBusinessRole, activePermissions, isClinic]);
  const transactionAccess = useMemo(() => {
    return !loading && businessId && userId && activeBusinessRole
      ? { businessId, scope: readScope, key: workspaceKey }
      : null;
  }, [loading, businessId, userId, activeBusinessRole, readScope, workspaceKey]);

  useLayoutEffect(() => {
    const reset = () => {
      workspaceRevision.invalidate();
      useMasterDataStore.getState().setBusinessId(null);
      useBankStore.getState().setBusinessId(null);
      useExpenseStore.getState().setBusinessId(null);
      useClinicStore.getState().setBusinessId(null);
      useReportStore.getState().setBusinessId(null);
      useNotificationStore.getState().resetWorkspace();
      setTransactionAccess(null);
    };

    if (!transactionAccess) {
      reset();
      return;
    }

    const id = transactionAccess.businessId;
    const parties = checkPermission('parties');
    const inventory = checkPermission('inventory');
    useMasterDataStore.getState().setBusinessId(parties || inventory ? id : null, parties, inventory);
    useBankStore.getState().setBusinessId(checkPermission('banking') ? id : null);
    useExpenseStore.getState().setBusinessId(checkPermission('expenses') ? id : null, checkPermission('expenses', 'edit'));
    useClinicStore.getState().setBusinessId(isClinic && checkPermission('clinic') ? id : null);
    useReportStore.getState().setBusinessId(checkPermission('reports') ? id : null);
    setTransactionAccess(transactionAccess);
    return reset;
  }, [checkPermission, isClinic, setTransactionAccess, transactionAccess]);

  if (currentAccess !== transactionAccess) return null;

  return (
    <WorkspaceContent key={transactionAccess?.key}>
      {children}
    </WorkspaceContent>
  );
}

function WorkspaceContent({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  useLayoutEffect(() => {
    const store = useTransactionStore.getState();
    // These screens own their data sources. Chat and global search request the
    // ledger themselves if opened, so a direct visit need not read every entry.
    if (/^\/(settings|inventory|clinic)(\/|$)/.test(path) || path === '/expenses' || path === '/expenses/new') return;
    if (!store.access?.scope || store.transactionsReady || path === '/sales' || path === '/sales/collections' || path === '/sales/new' || path === '/reports/history' || path === '/reports/performance') return;
    if (['/purchases', '/purchases/new', '/purchases/import', '/purchases/orders', '/purchases/orders/new'].includes(path)) return;
    const purchase = /^\/purchases\/(orders\/)?([^/]+)$/.exec(path);
    if (purchase && !['orders', 'new'].includes(purchase[2])) {
      void store.loadPurchase(purchase[2], !!purchase[1]);
      return;
    }
    const invoice = /^\/sales\/([^/]+)(?:\/gst|\/payment\/new)?$/.exec(path);
    if (invoice && !['quotations', 'recurring'].includes(invoice[1])) {
      void store.loadInvoice(invoice[1]);
    } else {
      void store.fetchTransactions();
    }
  }, [path]);
  const { user, businessId, checkPermission, isOwner } = useAuth();
  const content = (
    <>
      <DashboardLayout>
        <PermissionGuard>{children}</PermissionGuard>
      </DashboardLayout>
      {path !== '/sales/new' && path !== '/dashboard' && path !== '/sales/collections' && path !== '/inventory' && user && businessId && checkPermission('aiTools') && <ChatAssistant />}
    </>
  );
  return isOwner && businessId && user ? <BriefingProvider key={businessId + ':' + user.uid} businessId={businessId}>{content}</BriefingProvider> : content;
}
