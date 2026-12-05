export interface FormValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
}

export interface FileValidationResult {
  isValid: boolean;
  error?: string;
  extension: string;
  sizeBytes: number;
  sizeLabel: string;
  formattedSize: string;
  estimatedTokens: number;
}

export function validateApiKeyForm(input: {
  name: string;
  rpm: number;
  permissions: string[];
}): FormValidationResult {
  const errors: Record<string, string> = {};
  const trimmedName = String(input.name || '').trim();
  if (!trimmedName || trimmedName.length < 2) {
    errors.name = 'Key name must be at least 2 characters.';
  } else if (trimmedName.length > 80) {
    errors.name = 'Key name must be under 80 characters.';
  }

  if (!Number.isFinite(input.rpm) || input.rpm < 1 || input.rpm > 10_000) {
    errors.rpm = 'Rate limit must be between 1 and 10,000 RPM.';
  }

  if (!Array.isArray(input.permissions) || input.permissions.length === 0) {
    errors.permissions = 'Select at least one permission scope.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateWebhookForm(input: {
  name: string;
  url: string;
  events: string[];
}): FormValidationResult {
  const errors: Record<string, string> = {};
  const trimmedName = String(input.name || '').trim();
  if (!trimmedName || trimmedName.length < 2) {
    errors.name = 'Webhook name must be at least 2 characters.';
  }

  const trimmedUrl = String(input.url || '').trim();
  try {
    const parsed = new URL(trimmedUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      errors.url = 'Webhook URL must use http:// or https://.';
    }
  } catch {
    errors.url = 'Enter a valid webhook endpoint URL.';
  }

  if (!Array.isArray(input.events) || input.events.length === 0) {
    errors.events = 'Select at least one webhook event.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

const MAX_KNOWLEDGE_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_KNOWLEDGE_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.pdf',
  '.docx',
  '.pptx',
  '.xlsx',
  '.csv',
  '.tsv',
  '.json',
  '.jsonl',
  '.yaml',
  '.yml',
  '.xml',
  '.html',
  '.css',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.py',
  '.rs',
  '.go',
  '.sh',
  '.sql',
  '.zip',
  '.log',
]);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateKnowledgeFile(file: File): FileValidationResult {
  const ext = file.name.includes('.') ? '.' + (file.name.split('.').pop() || '').toLowerCase() : '';
  const sizeBytes = Number(file.size) || 0;
  const sizeLabel = formatBytes(sizeBytes);
  const estimatedTokens = sizeBytes > 0 ? Math.max(1, Math.ceil(sizeBytes / 4)) : 0;

  if (sizeBytes <= 0) {
    return {
      isValid: false,
      error: 'Selected file is empty.',
      extension: ext,
      sizeBytes,
      sizeLabel,
      formattedSize: sizeLabel,
      estimatedTokens,
    };
  }
  if (sizeBytes > MAX_KNOWLEDGE_FILE_BYTES) {
    return {
      isValid: false,
      error: `File exceeds the 25 MB limit (${sizeLabel}).`,
      extension: ext,
      sizeBytes,
      sizeLabel,
      formattedSize: sizeLabel,
      estimatedTokens,
    };
  }
  if (ext && !ALLOWED_KNOWLEDGE_EXTENSIONS.has(ext)) {
    return {
      isValid: false,
      error: `Unsupported file type (${ext}).`,
      extension: ext,
      sizeBytes,
      sizeLabel,
      formattedSize: sizeLabel,
      estimatedTokens,
    };
  }
  return {
    isValid: true,
    extension: ext || '.txt',
    sizeBytes,
    sizeLabel,
    formattedSize: sizeLabel,
    estimatedTokens,
  };
}
