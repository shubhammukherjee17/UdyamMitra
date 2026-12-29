// Only static workspace paths. Never echo arbitrary URLs or document IDs.
const destinations = new Set([
  'sales', 'sales/new', 'purchases', 'purchases/new', 'support', 'inventory', 'inventory/import',
  'banking/new', 'settings/team', 'settings/workspace-data', 'reports', 'reports/gst', 'tools/ai-insights',
]);

export function loginDestination(next: string | null) {
  return next && destinations.has(next) ? '/' + next : '/dashboard';
}
