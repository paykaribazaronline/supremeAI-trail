import { resolveApiUrl } from '../config/env';
import { getWorkspaceAuthHeaders } from './workspaceAuth';

export interface ArtifactSharePayload {
  code: string;
  lang: string;
  title?: string;
}

export function encodeArtifactSharePayload(payload: ArtifactSharePayload): string {
  const json = JSON.stringify({
    code: payload.code,
    lang: payload.lang || 'html',
    title: payload.title || 'Shared Preview',
  });
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(json, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeArtifactSharePayload(encoded: string): ArtifactSharePayload | null {
  try {
    const raw = String(encoded || '').trim();
    if (!raw) return null;
    const base64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    let json = '';
    if (typeof Buffer !== 'undefined') {
      json = Buffer.from(padded, 'base64').toString('utf8');
    } else {
      const bin = atob(padded);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      json = new TextDecoder('utf-8').decode(bytes);
    }
    const parsed = JSON.parse(json) as Partial<ArtifactSharePayload>;
    if (typeof parsed.code !== 'string' || !parsed.code.trim()) return null;
    return {
      code: parsed.code,
      lang: typeof parsed.lang === 'string' && parsed.lang ? parsed.lang : 'html',
      title: typeof parsed.title === 'string' ? parsed.title : undefined,
    };
  } catch {
    return null;
  }
}

export function buildArtifactShareUrl(payload: ArtifactSharePayload, origin?: string): string {
  const base =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://supremeai-studio.pages.dev');
  const token = encodeArtifactSharePayload(payload);
  return `${base.replace(/\/+$/, '')}/?artifact=${encodeURIComponent(token)}`;
}

export async function publishPreviewArtifact(
  payload: ArtifactSharePayload
): Promise<{ url: string; id?: string; source: 'remote' | 'inline' }> {
  try {
    const res = await fetch(resolveApiUrl('/api/share/artifact'), {
      method: 'POST',
      headers: getWorkspaceAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = (await res.json().catch(() => null)) as { url?: string; id?: string } | null;
      if (data?.url) {
        return { url: data.url, id: data.id, source: 'remote' };
      }
    }
  } catch {
    // Fall back to self-contained URL hash/query encoding
  }
  return {
    url: buildArtifactShareUrl(payload),
    source: 'inline',
  };
}
