import { safeStorage } from './safeStorage';

/**
 * Builds authenticated headers for workspace and protected API requests.
 */
export function getWorkspaceAuthHeaders(
  extra: Record<string, string> = {}
): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const token =
    safeStorage.getItem('supremeai_access_token') ||
    safeStorage.getItem('supremeai_token') ||
    safeStorage.getItem('supremeai_guest_token') ||
    '';

  if (token && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}
