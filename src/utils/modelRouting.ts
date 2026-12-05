import type { UserRole } from '../types';

/**
 * Auto model routing is always enabled for standard users; admins may opt out
 * via saved preference when testing specific models.
 */
export function isAutoModelRoutingActive(
  savedAutoRouting: boolean | undefined,
  currentRole?: UserRole | string
): boolean {
  if (currentRole === 'admin') {
    return savedAutoRouting !== false;
  }
  return true;
}
