import { resolveApiUrl } from '../config/env';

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
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  remove: (widgetId: string) => void;
  reset?: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export const TURNSTILE_TOKEN_HEADER = 'X-Turnstile-Token';
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let cachedSiteKeyPromise: Promise<string> | null = null;
let scriptLoadPromise: Promise<TurnstileApi> | null = null;

export function fetchTurnstileSiteKey(): Promise<string> {
  if (cachedSiteKeyPromise) return cachedSiteKeyPromise;
  cachedSiteKeyPromise = (async () => {
    try {
      const res = await fetch(resolveApiUrl('/api/auth/captcha-config'), {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return '';
      const data = (await res.json().catch(() => null)) as {
        enabled?: boolean;
        siteKey?: string;
      } | null;
      if (data?.enabled && typeof data.siteKey === 'string' && data.siteKey.trim()) {
        return data.siteKey.trim();
      }
      return '';
    } catch {
      return '';
    }
  })();
  return cachedSiteKeyPromise;
}

export function loadTurnstileScript(): Promise<TurnstileApi> {
  if (typeof window !== 'undefined' && window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (scriptLoadPromise) return scriptLoadPromise;

  scriptLoadPromise = new Promise<TurnstileApi>((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('Turnstile requires a browser document.'));
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src^="${TURNSTILE_SCRIPT_SRC.split('?')[0]}"]`
    );
    const finish = () => {
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error('Turnstile API failed to initialize.'));
    };
    if (existing) {
      if (window.turnstile) {
        resolve(window.turnstile);
        return;
      }
      existing.addEventListener('load', finish, { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Turnstile script.')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = finish;
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Failed to load Turnstile script.'));
    };
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

export function captchaHeaders(token?: string | null): Record<string, string> {
  const cleaned = typeof token === 'string' ? token.trim() : '';
  return cleaned ? { [TURNSTILE_TOKEN_HEADER]: cleaned } : {};
}
