import { resolveApiUrl } from '../config/env';
import { nativeOrBrowserFetch } from '../bridge/platform';

export interface TurnstileRenderOptions {
  sitekey: string;
  theme?: 'light' | 'dark' | 'auto';
  appearance?: 'always' | 'execute' | 'interaction-only';
  size?: 'normal' | 'compact' | 'flexible';
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
}

export interface TurnstileApi {
  render: (container: HTMLElement | string, options: TurnstileRenderOptions) => string;
  remove: (widgetId: string) => void;
  reset?: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let cachedSiteKey: string | null | undefined;
let siteKeyInFlight: Promise<string | null> | null = null;
let scriptPromise: Promise<TurnstileApi> | null = null;

/**
 * বাংলা মন্তব্য: Cloudflare Turnstile সাইট কী `/api/auth/captcha-config` থেকে নিয়ে ক্যাশ করে।
 */
export async function fetchTurnstileSiteKey(): Promise<string | null> {
  if (cachedSiteKey !== undefined) return cachedSiteKey;
  if (siteKeyInFlight) return siteKeyInFlight;

  siteKeyInFlight = (async () => {
    try {
      const res = await nativeOrBrowserFetch(resolveApiUrl('/api/auth/captcha-config'), {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        cachedSiteKey = null;
        return null;
      }
      const data = (await res.json()) as { enabled?: boolean; siteKey?: string | null };
      const key =
        data?.enabled && typeof data.siteKey === 'string' && data.siteKey.trim()
          ? data.siteKey.trim()
          : null;
      cachedSiteKey = key;
      return key;
    } catch {
      cachedSiteKey = null;
      return null;
    } finally {
      siteKeyInFlight = null;
    }
  })();

  return siteKeyInFlight;
}

export function loadTurnstileScript(): Promise<TurnstileApi> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Turnstile requires a browser environment.'));
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const finish = () => {
      if (window.turnstile) {
        resolve(window.turnstile);
      } else {
        scriptPromise = null;
        reject(new Error('Cloudflare Turnstile API unavailable after script load.'));
      }
    };
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src^="${TURNSTILE_SCRIPT_URL.split('?')[0]}"]`
    );
    if (existing) {
      existing.addEventListener('load', finish, { once: true });
      existing.addEventListener(
        'error',
        () => {
          scriptPromise = null;
          reject(new Error('Turnstile script failed'));
        },
        { once: true }
      );
      return;
    }
    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = finish;
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Failed to load Cloudflare Turnstile script.'));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export function captchaHeaders(token?: string | null): Record<string, string> {
  const clean = typeof token === 'string' ? token.trim() : '';
  return clean ? { 'X-Turnstile-Token': clean } : {};
}
