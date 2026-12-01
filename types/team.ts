import type { Timestamp } from 'firebase/firestore';

export const TEAM_INVITE_EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export type PermissionLevel = 'none' | 'view' | 'edit';
export type ReportPermissionLevel = 'none' | 'view';

export interface ModulePermissions {
  sales: PermissionLevel;
  purchases: PermissionLevel;
  inventory: PermissionLevel;
  parties: PermissionLevel;
  banking: PermissionLevel;
  expenses: PermissionLevel;
  clinic: PermissionLevel;
  reports: ReportPermissionLevel;
  settings: PermissionLevel;   // edit = can manage team, only owner should get this
  aiTools: PermissionLevel;
}

export type BusinessRole = 
  | 'owner' 
  | 'manager' 
  | 'accountant' 
  | 'billing_executive' 
  | 'storekeeper' 
  | 'custom';

export interface BusinessMember {
  uid: string;                // Firebase Auth UID of the member
  email: string;
  displayName: string;
  role: BusinessRole;
  permissions: ModulePermissions;
  status: 'active' | 'invited' | 'revoked';
  invitedBy: string;           // uid of owner/admin who added them
  createdAt: string;
  updatedAt: string;
}

export interface BusinessInvite {
  id?: string;
  email: string;              // lowercase, normalized
  role: BusinessRole;
  permissions: ModulePermissions;
  invitedBy: string;
  businessId?: string;
  businessName?: string;
  createdAt: string;
  expiresAt: string;          // e.g. 7 days out (ISO timestamp)
  expiresAtUtc?: Timestamp;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
}

export const OWNER_PERMISSIONS: ModulePermissions = {
  sales: 'edit',
  purchases: 'edit',
  inventory: 'edit',
  parties: 'edit',
  banking: 'edit',
  expenses: 'edit',
  clinic: 'edit',
  reports: 'view',
  settings: 'edit',
  aiTools: 'edit'
};

export const ROLE_PRESETS: Record<Exclude<BusinessRole, 'custom'>, ModulePermissions> = {
  owner: OWNER_PERMISSIONS,
  manager: {
    sales: 'edit',
    purchases: 'edit',
    inventory: 'edit',
    parties: 'edit',
    banking: 'edit',
    expenses: 'edit',
    clinic: 'edit',
    reports: 'view',
    settings: 'view', // Manager cannot edit settings (cannot add/remove team members)
    aiTools: 'edit'
  },
  accountant: {
    sales: 'edit',
    purchases: 'edit',
    inventory: 'view',
    parties: 'edit',
    banking: 'edit',
    expenses: 'edit',
    clinic: 'view',
    reports: 'view',
    settings: 'none',
    aiTools: 'view'
  },
  billing_executive: {
    sales: 'edit',
    purchases: 'none',
    inventory: 'view',
    parties: 'edit',
    banking: 'none',
    expenses: 'none',
    clinic: 'none',
    reports: 'none',
    settings: 'none',
    aiTools: 'none'
  },
  storekeeper: {
    sales: 'none',
    purchases: 'edit',
    inventory: 'edit',
    parties: 'view',
    banking: 'none',
    expenses: 'none',
    clinic: 'none',
    reports: 'none',
    settings: 'none',
    aiTools: 'none'
  }
};

export const ROLE_DESCRIPTIONS: Record<BusinessRole, { title: string; description: string; badgeColor: string }> = {
  owner: {
    title: 'Owner',
    description: 'Full unrestricted access to all financial vaults, clinic records, team settings, and ownership management.',
    badgeColor: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
  },
  manager: {
    title: 'Manager',
    description: 'Can manage daily sales, purchases, inventory, parties, and banking. Cannot add or delete team members.',
    badgeColor: 'bg-blue-500/15 text-blue-400 border-blue-500/30'
  },
  accountant: {
    title: 'Accountant',
    description: 'Financial ledger, cashbooks, billing, reports, and payments. View-only access to stock and clinic records.',
    badgeColor: 'bg-purple-500/15 text-purple-400 border-purple-500/30'
  },
  billing_executive: {
    title: 'Billing Executive',
    description: 'Create and print sales invoices, quotes, and customer parties. Stock lookup only. No access to purchases or banking.',
    badgeColor: 'bg-amber-500/15 text-amber-400 border-amber-500/30'
  },
  storekeeper: {
    title: 'Storekeeper',
    description: 'Inventory management, stock inward purchases, godown transfers, and supplier list. No access to financial margins or billing.',
    badgeColor: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30'
  },
  custom: {
    title: 'Custom Role',
    description: 'Tailored permissions configured module-by-module by the business owner.',
    badgeColor: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30'
  }
};

export const MODULE_LABELS: Record<keyof ModulePermissions, { label: string; description: string }> = {
  sales: { label: 'Sales & Invoicing', description: 'Invoices, quotations, estimates, and payment collection' },
  purchases: { label: 'Purchases & Bills', description: 'Purchase orders, vendor bills, and procurement' },
  inventory: { label: 'Inventory & Stock', description: 'Product catalog, warehouses, stock adjustments, and transfers' },
  parties: { label: 'Parties (Customers & Vendors)', description: 'Customer directory, vendor records, and contact ledgers' },
  banking: { label: 'Banking & Cash', description: 'Bank accounts, cash accounts, and balance tracking' },
  expenses: { label: 'Expenses', description: 'Operating costs, expense vouchers, and category allocation' },
  clinic: { label: 'Clinic & Healthcare', description: 'Patient records, clinical OPD/IPD billing, tariffs, and doctors' },
  reports: { label: 'Reports & Analytics', description: 'P&L, GST reconciliation, stock valuation, and party ledgers' },
  settings: { label: 'Settings & Workspace', description: 'Business metadata, branding, and team management' },
  aiTools: { label: 'AI Insights & Utilities', description: 'Margin calculator, tax assistant, and chat insights' }
};

export function getDefaultPermissionsForRole(role: BusinessRole): ModulePermissions {
  if (role === 'custom') {
    return {
      sales: 'view',
      purchases: 'none',
      inventory: 'view',
      parties: 'view',
      banking: 'none',
      expenses: 'none',
      clinic: 'none',
      reports: 'none',
      settings: 'none',
      aiTools: 'view'
    };
  }
  return { ...ROLE_PRESETS[role] };
}

export function hasPermissionLevel(
  permissions: ModulePermissions | null | undefined,
  role: BusinessRole | null | undefined,
  module: keyof ModulePermissions,
  requiredLevel: PermissionLevel = 'view'
): boolean {
  if (role === 'owner') return true;
  if (!permissions) return false;

  const currentLevel = permissions[module];
  if (!currentLevel || currentLevel === 'none') return false;

  if (requiredLevel === 'view') {
    return currentLevel === 'view' || currentLevel === 'edit';
  }
  return currentLevel === 'edit';
}
