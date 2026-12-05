export type SandboxRuntime =
  | 'javascript'
  | 'typescript'
  | 'html'
  | 'jsx'
  | 'tsx'
  | 'css'
  | 'svg'
  | 'json';

export const SANDBOX_RUNTIME_LABELS: Record<SandboxRuntime, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  html: 'HTML',
  jsx: 'React JSX',
  tsx: 'React TSX',
  css: 'CSS',
  svg: 'SVG',
  json: 'JSON',
};

export function resolveSandboxLanguage(
  rawLang?: string,
  sourceCode?: string
): { runtime: SandboxRuntime | 'unsupported'; originalLang: string } {
  const originalLang = String(rawLang || '').trim().toLowerCase();
  const code = String(sourceCode || '').trim();

  if (originalLang === 'js' || originalLang === 'javascript' || originalLang === 'mjs') {
    return { runtime: 'javascript', originalLang };
  }
  if (originalLang === 'ts' || originalLang === 'typescript') {
    return { runtime: 'typescript', originalLang };
  }
  if (originalLang === 'jsx' || originalLang === 'react') {
    return { runtime: 'jsx', originalLang };
  }
  if (originalLang === 'tsx') {
    return { runtime: 'tsx', originalLang };
  }
  if (originalLang === 'html' || originalLang === 'htm') {
    return { runtime: 'html', originalLang };
  }
  if (originalLang === 'css' || originalLang === 'scss') {
    return { runtime: 'css', originalLang };
  }
  if (originalLang === 'svg') {
    return { runtime: 'svg', originalLang };
  }
  if (originalLang === 'json' || originalLang === 'jsonc') {
    return { runtime: 'json', originalLang };
  }

  if (!originalLang && code) {
    if (/^<!doctype\s+html|^<html[\s>]/i.test(code)) {
      return { runtime: 'html', originalLang: 'html' };
    }
    if (/^<svg[\s>]/i.test(code)) return { runtime: 'svg', originalLang: 'svg' };
    if (/^[\[{]/.test(code)) {
      try {
        JSON.parse(code);
        return { runtime: 'json', originalLang: 'json' };
      } catch {
        // Not valid JSON
      }
    }
    if (/export\s+default\s+function|return\s*\(\s*</.test(code)) {
      return { runtime: 'tsx', originalLang: 'tsx' };
    }
    return { runtime: 'javascript', originalLang: 'javascript' };
  }

  return { runtime: 'unsupported', originalLang };
}
