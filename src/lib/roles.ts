import type { UserRole } from '@/types/database';

export function isStaffRole(role: UserRole | string | undefined | null): boolean {
  return role === 'admin' || role === 'faculty';
}

export function isSuperAdminRole(role: UserRole | string | undefined | null): boolean {
  return role === 'admin';
}
