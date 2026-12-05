import { resolveApiUrl } from '../config/env';
import { nativeOrBrowserFetch } from '../bridge/platform';

export class HttpError extends Error {
  public readonly status: number;
  public readonly body: unknown;

  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.body = body;
  }
}

export interface FetchJsonOptions extends RequestInit {
  timeoutMs?: number;
}

/**
 * বাংলা মন্তব্য: টাইমআউট ও JSON পার্সিংসহ নিরাপদ fetch হেল্পার।
 */
export async function fetchJson<T = unknown>(
  url: string,
  options: FetchJsonOptions = {}
): Promise<T> {
  const { timeoutMs = 15_000, signal: externalSignal, ...init } = options;
  const controller = new AbortController();
  let timedOut = false;

  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    const resolvedUrl = resolveApiUrl(url);
    const response = await nativeOrBrowserFetch(resolvedUrl, {
      credentials: init.credentials ?? 'include',
      ...init,
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.toLowerCase().includes('application/json');
    const rawText = await response.text();
    let body: unknown = rawText;

    if (rawText.trim()) {
      if (isJson || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
        try {
          body = JSON.parse(rawText);
        } catch {
          if (response.ok) {
            throw new HttpError(0, 'Invalid JSON response from server', rawText);
          }
        }
      } else if (response.ok) {
        throw new HttpError(0, 'Expected JSON response from server', rawText);
      }
    } else {
      body = {};
    }

    if (!response.ok) {
      const errorMessage =
        (typeof body === 'object' &&
          body !== null &&
          'error' in body &&
          typeof (body as { error?: unknown }).error === 'string' &&
          (body as { error: string }).error) ||
        `HTTP ${response.status}`;
      throw new HttpError(response.status, errorMessage, body);
    }

    return body as T;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (timedOut) {
      throw new HttpError(0, `Request timed out after ${timeoutMs}ms`);
    }
    throw new HttpError(0, err instanceof Error ? err.message : 'Network request failed');
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}
