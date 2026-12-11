export const ROLES = [
  'SUPER_ADMIN',
  'COMPANY_OWNER',
  'FARM_MANAGER',
  'SUPERVISOR',
  'VETERINARIAN',
  'INVENTORY_STAFF',
  'FINANCE_STAFF',
  'FARM_WORKER',
] as const;

export type UserRole = (typeof ROLES)[number];

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  COMPANY_OWNER: 'Company Owner',
  FARM_MANAGER: 'Farm Manager',
  SUPERVISOR: 'Supervisor',
  VETERINARIAN: 'Veterinarian',
  INVENTORY_STAFF: 'Inventory Staff',
  FINANCE_STAFF: 'Finance Staff',
  FARM_WORKER: 'Farm Worker',
};

export const MODULES = [
  'overview',
  'farms',
  'livestock',
  'health',
  'feed',
  'monitoring',
  'breeding',
  'analytics',
  'inventory',
  'procurement',
  'finance',
  'employees',
  'tasks',
  'iot',
  'reports',
  'notifications',
  'settings',
] as const;

export type ModuleKey = (typeof MODULES)[number];
export type PermissionAction = 'canView' | 'canCreate' | 'canEdit' | 'canDelete' | 'canApprove';

export interface ModulePermission {
  module: ModuleKey;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
}

const fullAccess = (module: ModuleKey): ModulePermission => ({
  module,
  canView: true,
  canCreate: true,
  canEdit: true,
  canDelete: true,
  canApprove: true,
});

const readOnly = (module: ModuleKey): ModulePermission => ({
  module,
  canView: true,
  canCreate: false,
  canEdit: false,
  canDelete: false,
  canApprove: false,
});

const noAccess = (module: ModuleKey): ModulePermission => ({
  module,
  canView: false,
  canCreate: false,
  canEdit: false,
  canDelete: false,
  canApprove: false,
});

export function getDefaultPermissionsForRole(role: UserRole): Record<ModuleKey, ModulePermission> {
  const perms = {} as Record<ModuleKey, ModulePermission>;

  for (const mod of MODULES) {
    if (role === 'SUPER_ADMIN' || role === 'COMPANY_OWNER') {
      perms[mod] = fullAccess(mod);
    } else if (role === 'FARM_MANAGER') {
      if (mod === 'finance') perms[mod] = readOnly(mod);
      else if (mod === 'settings') perms[mod] = readOnly(mod);
      else perms[mod] = fullAccess(mod);
    } else if (role === 'SUPERVISOR') {
      if (mod === 'finance' || mod === 'settings') perms[mod] = noAccess(mod);
      else if (mod === 'procurement') perms[mod] = readOnly(mod);
      else if (mod === 'tasks' || mod === 'employees' || mod === 'monitoring') perms[mod] = fullAccess(mod);
      else perms[mod] = { module: mod, canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: true };
    } else if (role === 'VETERINARIAN') {
      if (mod === 'health' || mod === 'breeding') perms[mod] = fullAccess(mod);
      else if (['overview', 'livestock', 'monitoring', 'analytics', 'reports', 'notifications', 'feed'].includes(mod)) {
        perms[mod] = { module: mod, canView: true, canCreate: mod === 'livestock', canEdit: mod === 'livestock', canDelete: false, canApprove: false };
      } else {
        perms[mod] = noAccess(mod);
      }
    } else if (role === 'INVENTORY_STAFF') {
      if (mod === 'inventory' || mod === 'procurement' || mod === 'feed') perms[mod] = fullAccess(mod);
      else if (['overview', 'farms', 'reports', 'notifications'].includes(mod)) perms[mod] = readOnly(mod);
      else perms[mod] = noAccess(mod);
    } else if (role === 'FINANCE_STAFF') {
      if (mod === 'finance' || mod === 'procurement' || mod === 'reports') perms[mod] = fullAccess(mod);
      else if (['overview', 'farms', 'analytics', 'inventory', 'notifications'].includes(mod)) perms[mod] = readOnly(mod);
      else perms[mod] = noAccess(mod);
    } else {
      // FARM_WORKER
      if (['overview', 'livestock', 'feed', 'tasks', 'notifications'].includes(mod)) {
        perms[mod] = {
          module: mod,
          canView: true,
          canCreate: mod === 'feed' || mod === 'tasks',
          canEdit: mod === 'tasks',
          canDelete: false,
          canApprove: false,
        };
      } else if (mod === 'health' || mod === 'monitoring') {
        perms[mod] = { module: mod, canView: true, canCreate: true, canEdit: false, canDelete: false, canApprove: false };
      } else {
        perms[mod] = noAccess(mod);
      }
    }
  }

  return perms;
}
