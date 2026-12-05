import { transform } from 'sucrase';
import { secureRandomToken } from './secureRandom';

export type PreviewTranspileLang = 'js' | 'jsx' | 'ts' | 'tsx';

export type PreviewTranspileResult =
  | { ok: true; code: string; error?: undefined }
  | { ok: false; code: string; error: string };

/**
 * Transpiles JSX/TSX/TypeScript source into browser-executable JS using Sucrase.
 */
export function transpileForPreview(
  source: string,
  lang: PreviewTranspileLang | string = 'tsx'
): PreviewTranspileResult {
  const norm = String(lang || 'tsx').toLowerCase();
  const transforms: Array<'typescript' | 'jsx'> = [];
  if (norm === 'ts' || norm === 'tsx' || norm === 'typescript') {
    transforms.push('typescript');
  }
  if (norm === 'jsx' || norm === 'tsx' || norm === 'react') {
    transforms.push('jsx');
  }
  if (transforms.length === 0) {
    return { ok: true, code: source };
  }

  try {
    const out = transform(source, {
      transforms,
      jsxRuntime: 'classic',
      jsxPragma: 'React.createElement',
      jsxFragmentPragma: 'React.Fragment',
      disableESTransforms: true,
    });
    return { ok: true, code: out.code };
  } catch (err) {
    return {
      ok: false,
      code: source,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Injects a per-render CSP nonce onto inline <script> tags and CSP meta tag if present.
 */
export function applyRuntimeCspNonceToHtml(html: string): string {
  const raw = String(html || '');
  if (!raw) return '';
  const nonce = secureRandomToken(24);
  const withScriptNonces = raw.replace(
    /<script(?![^>]*\bnonce=)([^>]*)>/gi,
    `<script nonce="${nonce}"$1>`
  );
  if (withScriptNonces.includes('__SUPREMEAI_CSP_NONCE__')) {
    return withScriptNonces.replaceAll('__SUPREMEAI_CSP_NONCE__', nonce);
  }
  return withScriptNonces;
}
