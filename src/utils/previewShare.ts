import { resolveApiUrl } from '../config/env';
import { nativeOrBrowserFetch } from '../bridge/platform';
import { getWorkspaceAuthHeaders } from './workspaceAuth';

export interface PreviewSharePayload {
  code: string;
  lang: string;
  title?: string;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(token: string): string {
  const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((token.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeArtifactSharePayload(payload: PreviewSharePayload): string {
  return toBase64Url(
    JSON.stringify({
      c: payload.code,
      l: payload.lang,
      t: payload.title || 'Shared Preview',
    })
  );
}

export function decodeArtifactSharePayload(token: string): PreviewSharePayload | null {
  const clean = String(token || '').trim();
  if (!clean) return null;
  try {
    const parsed = JSON.parse(fromBase64Url(clean)) as {
      c?: unknown;
      l?: unknown;
      t?: unknown;
      code?: unknown;
      lang?: unknown;
      title?: unknown;
    };
    const code = typeof parsed.c === 'string' ? parsed.c : typeof parsed.code === 'string' ? parsed.code : '';
    const lang = typeof parsed.l === 'string' ? parsed.l : typeof parsed.lang === 'string' ? parsed.lang : 'html';
    const title =
      typeof parsed.t === 'string'
        ? parsed.t
        : typeof parsed.title === 'string'
          ? parsed.title
          : 'Shared Preview';
    if (!code) return null;
    return { code, lang, title };
  } catch {
    return null;
  }
}

export function buildArtifactShareUrl(
  payload: PreviewSharePayload,
  origin?: string
): string {
  const base =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://supremeai-studio.pages.dev');
  const encoded = encodeArtifactSharePayload(payload);
  return `${base.replace(/\/+$/, '')}/?artifact=${encodeURIComponent(encoded)}`;
}

export async function publishPreviewArtifact(
  payload: PreviewSharePayload
): Promise<{ url: string; id?: string; source: 'remote' | 'inline' }> {
  try {
    const res = await nativeOrBrowserFetch(resolveApiUrl('/api/share/artifact'), {
      method: 'POST',
      headers: getWorkspaceAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = (await res.json()) as { url?: string; id?: string };
      if (typeof data?.url === 'string' && data.url.trim()) {
        return { url: data.url.trim(), id: data.id, source: 'remote' };
      }
    }
  } catch {
    // Fallback to inline URL share token
  }
  return {
    url: buildArtifactShareUrl(payload),
    source: 'inline',
  };
}
