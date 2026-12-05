import type { WorkbenchRunSettings } from '../types';

export const DEFAULT_WORKBENCH_RUN_SETTINGS: WorkbenchRunSettings = {
  thinkingLevel: 'MEDIUM',
  enableSearchGrounding: true,
  responseMimeType: 'text/plain',
  jsonSchemaText: '',
  agentLoopEnabled: false,
  moaVerify: false,
  thinkingMode: 'auto',
  searchMode: 'auto',
};

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.json',
  '.jsonl',
  '.csv',
  '.tsv',
  '.xml',
  '.yaml',
  '.yml',
  '.toml',
  '.ini',
  '.env',
  '.html',
  '.htm',
  '.css',
  '.scss',
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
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
  '.rb',
  '.php',
  '.sh',
  '.bash',
  '.zsh',
  '.sql',
  '.graphql',
  '.svg',
  '.log',
]);

export function isTextReadableMimeOrFilename(mimeType?: string, filename?: string): boolean {
  const mime = String(mimeType || '').toLowerCase();
  if (
    mime.startsWith('text/') ||
    mime.includes('json') ||
    mime.includes('xml') ||
    mime.includes('javascript') ||
    mime.includes('typescript') ||
    mime.includes('yaml') ||
    mime.includes('csv')
  ) {
    return true;
  }
  const name = String(filename || '').toLowerCase();
  const dot = name.lastIndexOf('.');
  if (dot >= 0 && TEXT_EXTENSIONS.has(name.slice(dot))) {
    return true;
  }
  return false;
}

export function decodeBase64AttachmentText(data?: string, maxChars = 18_000): string {
  const raw = String(data || '').trim();
  if (!raw) return '';
  const payload = raw.includes(',') && raw.startsWith('data:') ? raw.slice(raw.indexOf(',') + 1) : raw;

  try {
    let decoded = '';
    if (typeof Buffer !== 'undefined') {
      decoded = Buffer.from(payload, 'base64').toString('utf8');
    } else if (typeof atob === 'function') {
      const bin = atob(payload);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
    const cleaned = decoded.split('\u0000').join('').trim();
    if (maxChars > 0 && cleaned.length > maxChars) {
      return `${cleaned.slice(0, maxChars)}\n...[truncated]`;
    }
    return cleaned;
  } catch {
    return '';
  }
}

export function validateJsonSchemaInput(text: string): {
  valid: boolean;
  parsed?: Record<string, unknown>;
  error?: string;
} {
  const trimmed = String(text || '').trim();
  if (!trimmed) return { valid: true };
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'JSON schema must be a JSON object.' };
    }
    return { valid: true, parsed: parsed as Record<string, unknown> };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid JSON schema.',
    };
  }
}
