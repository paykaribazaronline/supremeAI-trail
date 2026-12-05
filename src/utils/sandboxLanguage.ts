export type SandboxRuntime = 'javascript' | 'typescript' | 'tsx' | 'html' | 'json';

export const SANDBOX_RUNTIME_LABELS: Record<SandboxRuntime, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  tsx: 'React (TSX)',
  html: 'HTML / DOM',
  json: 'JSON',
};

export function resolveSandboxLanguage(
  lang?: string | null,
  code?: string
): {
  runtime: SandboxRuntime | 'unsupported';
  supported: boolean;
  originalLang: string;
} {
  const norm = String(lang || '').trim().toLowerCase();
  if (!norm) {
    const trimmed = String(code || '').trim();
    if (/^<!doctype\s+html|^<html|^<svg/i.test(trimmed)) {
      return { runtime: 'html', supported: true, originalLang: 'html' };
    }
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        JSON.parse(trimmed);
        return { runtime: 'json', supported: true, originalLang: 'json' };
      } catch {
        // Fall through to javascript
      }
    }
    return { runtime: 'javascript', supported: true, originalLang: 'javascript' };
  }
  if (norm === 'js' || norm === 'javascript' || norm === 'mjs' || norm === 'cjs') {
    return { runtime: 'javascript', supported: true, originalLang: norm };
  }
  if (norm === 'ts' || norm === 'typescript') {
    return { runtime: 'typescript', supported: true, originalLang: norm };
  }
  if (norm === 'tsx' || norm === 'jsx' || norm === 'react') {
    return { runtime: 'tsx', supported: true, originalLang: norm };
  }
  if (norm === 'html' || norm === 'htm' || norm === 'svg') {
    return { runtime: 'html', supported: true, originalLang: norm };
  }
  if (norm === 'json' || norm === 'jsonc') {
    return { runtime: 'json', supported: true, originalLang: norm };
  }
  return { runtime: 'unsupported', supported: false, originalLang: norm };
}
