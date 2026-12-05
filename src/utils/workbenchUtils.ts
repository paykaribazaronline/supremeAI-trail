import type { WorkbenchRunSettings } from '../types';

export const DEFAULT_WORKBENCH_RUN_SETTINGS: WorkbenchRunSettings = {
  thinkingLevel: 'medium',
  enableSearchGrounding: false,
  responseMimeType: 'text/plain',
  jsonSchemaText: '',
  agentLoopEnabled: false,
  moaVerify: false,
  thinkingMode: 'auto',
  searchMode: 'auto',
};

const TEXT_READABLE_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.json',
  '.jsonl',
  '.yaml',
  '.yml',
  '.toml',
  '.xml',
  '.csv',
  '.tsv',
  '.html',
  '.htm',
  '.css',
  '.scss',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.py',
  '.rs',
  '.go',
  '.java',
  '.kt',
  '.c',
  '.cpp',
  '.h',
  '.hpp',
  '.cs',
  '.php',
  '.rb',
  '.sh',
  '.bash',
  '.zsh',
  '.sql',
  '.env',
  '.ini',
  '.cfg',
  '.log',
  '.svg',
]);

export function isTextReadableMimeOrFilename(mimeType?: string, filename?: string): boolean {
  const mime = String(mimeType || '').toLowerCase();
  if (
    mime.startsWith('text/') ||
    mime.includes('json') ||
    mime.includes('xml') ||
    mime.includes('yaml') ||
    mime.includes('javascript') ||
    mime.includes('typescript') ||
    mime.includes('csv')
  ) {
    return true;
  }
  const name = String(filename || '').toLowerCase();
  const dot = name.lastIndexOf('.');
  if (dot >= 0 && TEXT_READABLE_EXTENSIONS.has(name.slice(dot))) {
    return true;
  }
  return false;
}

export function decodeBase64AttachmentText(dataUrlOrBase64: string, maxChars = 20_000): string {
  const raw = String(dataUrlOrBase64 || '').trim();
  if (!raw) return '';
  const commaIdx = raw.indexOf(',');
  const b64 = raw.startsWith('data:') && commaIdx >= 0 ? raw.slice(commaIdx + 1) : raw;
  try {
    let decoded: string;
    if (typeof Buffer !== 'undefined') {
      decoded = Buffer.from(b64, 'base64').toString('utf8');
    } else if (typeof atob === 'function') {
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    } else {
      return '';
    }
    return decoded.length > maxChars ? `${decoded.slice(0, maxChars)}\n... [truncated]` : decoded;
  } catch {
    return '';
  }
}

export function validateJsonSchemaInput(rawSchema: string): {
  valid: boolean;
  parsed?: Record<string, unknown>;
  error?: string;
} {
  const trimmed = String(rawSchema || '').trim();
  if (!trimmed) {
    return { valid: true };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'JSON Schema must be a JSON object.' };
    }
    return { valid: true, parsed: parsed as Record<string, unknown> };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid JSON Schema syntax.',
    };
  }
}
