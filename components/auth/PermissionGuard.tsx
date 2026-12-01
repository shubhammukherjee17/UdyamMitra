'use client';

import React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth, usePermission } from '@/hooks/useAuth';
import { ModulePermissions } from '@/types';
import { ArrowLeft, Lock, Loader2 } from 'lucide-react';

interface PermissionGuardProps {
  children: React.ReactNode;
}

// Mapping of route prefix to module permission requirement
type RoutePermission = { module: keyof ModulePermissions; level: 'view' | 'edit' };
const ROUTE_PERMISSION_MAP: (RoutePermission & { prefix: string })[] = [
  { prefix: '/settings/team', module: 'settings', level: 'edit' }, // Owner/Admin team management only
  { prefix: '/sales/new', module: 'sales', level: 'edit' },
  { prefix: '/sales', module: 'sales', level: 'view' },
  { prefix: '/purchases/new', module: 'purchases', level: 'edit' },
  { prefix: '/purchases/import', module: 'purchases', level: 'edit' },
  { prefix: '/purchases/orders/new', module: 'purchases', level: 'edit' },
  { prefix: '/purchases', module: 'purchases', level: 'view' },
  { prefix: '/inventory/new', module: 'inventory', level: 'edit' },
  { prefix: '/inventory', module: 'inventory', level: 'view' },
  { prefix: '/parties/new', module: 'parties', level: 'edit' },
  { prefix: '/parties', module: 'parties', level: 'view' },
  { prefix: '/expenses', module: 'expenses', level: 'view' },
  { prefix: '/banking', module: 'banking', level: 'view' },
  { prefix: '/clinic', module: 'clinic', level: 'view' },
  { prefix: '/reports', module: 'reports', level: 'view' },
  { prefix: '/tools', module: 'aiTools', level: 'view' }
];

function getRoutePermission(pathname: string): RoutePermission | undefined {
  if (/^\/sales\/[^/]+\/payment\/new$/.test(pathname)) return { module: 'sales', level: 'edit' };
  if (/^\/inventory\/[^/]+$/.test(pathname)) return { module: 'inventory', level: 'edit' };
  return ROUTE_PERMISSION_MAP.find(
    ({ prefix }) => pathname === prefix || pathname.startsWith(prefix + '/'),
  );
}

export function PermissionGuard({ children }: PermissionGuardProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { loading, isOwner, activeBusinessRole, checkPermission } = useAuth();

  // Owners have unrestricted access to all routes
  if (isOwner) {
    return <>{children}</>;
  }

  const matchingRule = getRoutePermission(pathname);

  if (!matchingRule) {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-zinc-500">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
      </div>
    );
  }

  const hasAccess = checkPermission(matchingRule.module, matchingRule.level);

  if (!hasAccess) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center max-w-lg mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 flex items-center justify-center mb-6 shadow-lg shadow-red-950/30">
          <Lock className="w-8 h-8" />
        </div>
        
        <span className="text-[10px] font-mono font-bold tracking-widest text-red-400 uppercase bg-red-500/10 px-3 py-1 rounded-full border border-red-500/20 mb-3">
          Access Restricted
        </span>

        <h2 className="text-2xl font-heading font-bold text-white mb-2">
          Permission Denied
        </h2>

        <p className="text-sm text-zinc-400 leading-relaxed mb-6">
          Your current role (<span className="text-white font-semibold capitalize">{activeBusinessRole?.replace('_', ' ') || 'Member'}</span>) does not have {matchingRule.level} permissions to access the <span className="text-emerald-400 font-semibold capitalize">{matchingRule.module}</span> module.
        </p>

        <div className="p-4 rounded-xl bg-zinc-900/80 border border-white/[0.06] text-xs text-zinc-400 text-left mb-6 w-full space-y-1">
          <div className="flex justify-between">
            <span className="text-zinc-500">Requested Path:</span>
            <span className="font-mono text-white truncate max-w-[200px]">{pathname}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-500">Required Privilege:</span>
            <span className="font-mono text-emerald-400 uppercase">{matchingRule.module} : {matchingRule.level}</span>
          </div>
        </div>

        <button
          onClick={() => router.push('/dashboard')}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-heading font-bold text-xs transition-all active:scale-[0.98] shadow-md shadow-emerald-500/20"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Dashboard</span>
        </button>
      </div>
    );
  }

  return <>{children}</>;
}

/**
 * Inline permission gate for wrapping buttons or actions
 */
export function PermissionGate({
  module,
  level = 'view',
  children,
  fallback = null
}: {
  module: keyof ModulePermissions;
  level?: 'view' | 'edit';
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const hasAccess = usePermission(module, level);
  if (!hasAccess) return <>{fallback}</>;
  return <>{children}</>;
}
