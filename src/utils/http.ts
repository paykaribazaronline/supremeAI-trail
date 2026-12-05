import { resolveApiUrl } from '../config/env';
import { nativeOrBrowserFetch } from '../bridge/platform';

export class HttpError extends Error {
  readonly status: number;
  readonly body: unknown;
  readonly url: string;

  constructor(message: string, status: number, body?: unknown, url = '') {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.body = body;
    this.url = url;
  }
}

export interface FetchJsonOptions extends RequestInit {
  timeoutMs?: number;
  rawUrl?: boolean;
}

export async function fetchJson<T = unknown>(
  inputUrl: string,
  options: FetchJsonOptions = {}
): Promise<T> {
  const { timeoutMs = 15_000, rawUrl = false, headers, signal, ...rest } = options;
  const resolvedUrl =
    rawUrl || /^https?:\/\//i.test(inputUrl) ? inputUrl : resolveApiUrl(inputUrl);

  const controller = new AbortController();
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
        }, timeoutMs)
      : null;

  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const response = await nativeOrBrowserFetch(resolvedUrl, {
      ...rest,
      headers: {
        Accept: 'application/json',
        ...(headers || {}),
      },
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json') || contentType.includes('+json');
    let body: unknown = null;

    if (response.status !== 204) {
      const text = await response.text().catch(() => '');
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
      }
    }

    if (!response.ok) {
      const msg =
        (body && typeof body === 'object' && 'error' in body && typeof (body as { error?: unknown }).error === 'string'
          ? (body as { error: string }).error
          : null) ||
        (body && typeof body === 'object' && 'message' in body && typeof (body as { message?: unknown }).message === 'string'
          ? (body as { message: string }).message
          : null) ||
        `HTTP ${response.status}`;
      throw new HttpError(msg, response.status, body, resolvedUrl);
    }

    if (!isJson && typeof body === 'string') {
      throw new HttpError('Expected JSON response', response.status, body, resolvedUrl);
    }

    return body as T;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(
      err instanceof Error ? err.message : String(err),
      0,
      undefined,
      resolvedUrl
    );
  } finally {
    if (timer) clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}
