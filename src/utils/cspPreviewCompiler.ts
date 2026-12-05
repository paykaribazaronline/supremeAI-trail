import { transform } from 'sucrase';

export function sanitizeCspNonce(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim();
  return /^[A-Za-z0-9+/=_-]{8,128}$/.test(cleaned) ? cleaned : '';
}

export function getDocumentCspNonce(): string {
  if (typeof document === 'undefined') return '';
  const meta = document.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]');
  if (meta?.content) {
    const clean = sanitizeCspNonce(meta.content);
    if (clean) return clean;
  }
  const scriptWithNonce = document.querySelector<HTMLScriptElement>('script[nonce]');
  if (scriptWithNonce) {
    const val = scriptWithNonce.nonce || scriptWithNonce.getAttribute('nonce') || '';
    return sanitizeCspNonce(val);
  }
  return '';
}

export function formatCspNonceAttr(nonce?: string): string {
  const safe = sanitizeCspNonce(nonce);
  return safe ? ` nonce="${safe}"` : '';
}

export function injectCspNonceIntoHtmlTags(html: string, nonce?: string): string {
  const safe = sanitizeCspNonce(nonce);
  if (!safe || !html) return html;
  return html.replace(/<(script|style)(\s[^>]*?)?>/gi, (match, tag: string, attrs = '') => {
    if (/\bnonce\s*=/i.test(attrs)) return match;
    return `<${tag} nonce="${safe}"${attrs}>`;
  });
}

export function applyRuntimeCspNonceToHtml(html: string): string {
  const nonce = getDocumentCspNonce();
  return nonce ? injectCspNonceIntoHtmlTags(html, nonce) : html;
}

export function validateJavaScriptSyntax(code: string): { ok: true } | { ok: false; error: string } {
  try {
    // Use sucrase transform as syntax validation without eval
    transform(code, { transforms: ['typescript', 'jsx'] });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Syntax validation failed.',
    };
  }
}

export function transpileForPreview(
  source: string,
  lang: 'js' | 'jsx' | 'ts' | 'tsx' = 'tsx'
): { ok: true; code: string } | { ok: false; code: string; error: string } {
  try {
    const transforms: Array<'typescript' | 'jsx'> =
      lang === 'tsx'
        ? ['typescript', 'jsx']
        : lang === 'ts'
          ? ['typescript']
          : lang === 'jsx'
            ? ['jsx']
            : [];
    const result = transform(String(source || ''), {
      transforms,
      jsxRuntime: 'classic',
      production: true,
    });
    return { ok: true, code: result.code };
  } catch (err) {
    return {
      ok: false,
      code: source,
      error: err instanceof Error ? err.message : 'Preview transpilation failed.',
    };
  }
}
