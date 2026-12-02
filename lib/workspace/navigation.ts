import type { ModulePermissions } from '@/types';

export type CheckWorkspacePermission = (module: keyof ModulePermissions, level?: 'view' | 'edit') => boolean;
type RoutePermission = { module: keyof ModulePermissions; level: 'view' | 'edit' };

const editRoutes: [RegExp, keyof ModulePermissions][] = [
  [/^\/sales\/(?:new|[^/]+\/payment\/new)$/, 'sales'],
  [/^\/purchases\/(?:new|import|orders\/new)$/, 'purchases'],
  [/^\/inventory\/(?:import|[^/]+)$/, 'inventory'],
  [/^\/parties\/[^/]+$/, 'parties'],
  [/^\/banking\/[^/]+$/, 'banking'],
];
const viewRoutes: Record<string, keyof ModulePermissions> = {
  sales: 'sales', purchases: 'purchases', inventory: 'inventory', parties: 'parties',
  expenses: 'expenses', banking: 'banking', clinic: 'clinic', reports: 'reports', settings: 'settings', tools: 'aiTools',
};

export function workspaceRoutePermission(pathname: string): RoutePermission | undefined {
  const path = pathname.replace(/\/$/, '');
  const edit = editRoutes.find(([pattern]) => pattern.test(path));
  if (edit) return { module: edit[1], level: 'edit' };
  const workspaceModule = viewRoutes[path.split('/')[1]];
  return typeof workspaceModule === 'string' ? { module: workspaceModule, level: 'view' } : undefined;
}

export function workspaceCreateAction(checkPermission: CheckWorkspacePermission) {
  if (checkPermission('sales', 'edit')) return { href: '/sales/new', label: 'New Invoice' };
  if (checkPermission('purchases', 'edit')) return { href: '/purchases/new', label: 'New Purchase Bill' };
  return null;
}
