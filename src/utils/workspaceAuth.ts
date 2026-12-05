import { safeStorage } from './safeStorage';

const ACCESS_TOKEN_STORAGE_KEY = 'supremeai_access_token';
const AUTH_STORAGE_KEY = 'supremeai_studio_auth';

function readStoredBearerToken(): string | null {
  try {
    const direct = safeStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
    if (direct && direct.trim()) return direct.trim();
    const rawAuth = safeStorage.getItem(AUTH_STORAGE_KEY);
    if (rawAuth) {
      const parsed = JSON.parse(rawAuth) as { token?: unknown };
      if (typeof parsed?.token === 'string' && parsed.token.trim()) {
        return parsed.token.trim();
      }
    }
  } catch {
    // Ignore storage read failures
  }
  return null;
}

/**
 * বাংলা মন্তব্য: ওয়ার্কস্পেস API কলগুলোর জন্য Bearer ও অ্যাডমিন অথ হেডার তৈরি করে।
 */
export function getWorkspaceAuthHeaders(
  extra: Record<string, string> = {}
): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const token = readStoredBearerToken();
  if (token && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      const adminToken = sessionStorage.getItem('supremeai_admin_token');
      if (adminToken && adminToken.trim() && !headers['X-Admin-Token']) {
        headers['X-Admin-Token'] = adminToken.trim();
      }
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
  return headers;
}
