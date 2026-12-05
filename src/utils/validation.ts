export interface FormValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
}

export interface FileValidationResult {
  isValid: boolean;
  error?: string;
  sizeKb: number;
  formattedSize: string;
  extension: string;
}

const ALLOWED_KNOWLEDGE_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.pdf',
  '.docx',
  '.pptx',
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

const MAX_KNOWLEDGE_FILE_BYTES = 25 * 1024 * 1024;

export function validateApiKeyForm(input: {
  name: string;
  rateLimitRpm?: number | string;
  scopes?: string[];
}): FormValidationResult {
  const errors: Record<string, string> = {};
  const trimmedName = String(input.name || '').trim();
  if (!trimmedName) {
    errors.name = 'API key name is required.';
  } else if (trimmedName.length < 2) {
    errors.name = 'API key name must be at least 2 characters.';
  } else if (trimmedName.length > 80) {
    errors.name = 'API key name must be 80 characters or fewer.';
  }

  if (input.rateLimitRpm !== undefined && input.rateLimitRpm !== '') {
    const rpm = Number(input.rateLimitRpm);
    if (!Number.isFinite(rpm) || rpm < 1 || rpm > 100_000) {
      errors.rateLimitRpm = 'Rate limit must be between 1 and 100,000 RPM.';
    }
  }

  if (input.scopes && input.scopes.length === 0) {
    errors.scopes = 'Select at least one permission scope.';
  }

  return { isValid: Object.keys(errors).length === 0, errors };
}

export function validateWebhookForm(input: {
  name: string;
  url: string;
  events: string[];
}): FormValidationResult {
  const errors: Record<string, string> = {};
  const trimmedName = String(input.name || '').trim();
  if (!trimmedName) {
    errors.name = 'Webhook name is required.';
  } else if (trimmedName.length > 80) {
    errors.name = 'Webhook name must be 80 characters or fewer.';
  }

  const trimmedUrl = String(input.url || '').trim();
  if (!trimmedUrl) {
    errors.url = 'Endpoint URL is required.';
  } else {
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        errors.url = 'Endpoint URL must use http:// or https://.';
      }
    } catch {
      errors.url = 'Enter a valid webhook URL.';
    }
  }

  if (!Array.isArray(input.events) || input.events.length === 0) {
    errors.events = 'Select at least one webhook event.';
  }

  return { isValid: Object.keys(errors).length === 0, errors };
}

function formatBytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function validateKnowledgeFile(file: File | null | undefined): FileValidationResult {
  if (!file) {
    return {
      isValid: false,
      error: 'Please select a file.',
      sizeKb: 0,
      formattedSize: '0 B',
      extension: '',
    };
  }
  const dotIdx = file.name.lastIndexOf('.');
  const extension = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
  const sizeKb = Math.max(1, Math.round(file.size / 1024));
  const formattedSize = formatBytesLabel(file.size);

  if (file.size <= 0) {
    return {
      isValid: false,
      error: 'Selected file is empty.',
      sizeKb: 0,
      formattedSize,
      extension,
    };
  }
  if (file.size > MAX_KNOWLEDGE_FILE_BYTES) {
    return {
      isValid: false,
      error: 'File exceeds the 25 MB knowledge upload limit.',
      sizeKb,
      formattedSize,
      extension,
    };
  }
  if (extension && !ALLOWED_KNOWLEDGE_EXTENSIONS.has(extension)) {
    return {
      isValid: false,
      error: `Unsupported file format (${extension}).`,
      sizeKb,
      formattedSize,
      extension,
    };
  }

  return { isValid: true, sizeKb, formattedSize, extension };
}
