// বাংলা মন্তব্য: Web Crypto (HMAC-SHA256) ভিত্তিক সার্ভার-যাচাইকৃত অ্যাডমিন স্টেপ-আপ টোকেন।
// এটি Cloudflare Pages Edge এবং Node.js Express উভয় রানটাইমে অভিন্নভাবে কাজ করে।

export const ADMIN_STEP_UP_HEADER = 'X-Admin-StepUp-Token';
export const ADMIN_STEP_UP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const TOKEN_PREFIX = 'st1';
const DOMAIN_SEPARATOR = 'supremeai-admin-stepup-v1:';

export type AdminStepUpMethod = 'totp' | 'passkey';

export interface AdminStepUpPayload {
  actor: string;
  method: AdminStepUpMethod;
  iat: number;
  exp: number;
  nonce: string;
}

export interface MintedStepUpToken {
  token: string;
  actor: string;
  method: AdminStepUpMethod;
  issuedAt: string;
  expiresAt: string;
  ttlSeconds: number;
}

export interface VerifyStepUpResult {
  valid: boolean;
  payload?: AdminStepUpPayload;
  reason?:
    | 'missing'
    | 'malformed'
    | 'invalid_signature'
    | 'expired'
    | 'actor_mismatch';
}

// বাংলা মন্তব্য: env সিক্রেট না থাকলে রানটাইম-নির্দিষ্ট এফিমেরাল কী তৈরি হয় (কখনই হার্ডকোডেড স্ট্রিং নয়)।
let ephemeralRuntimeSecret: string | null = null;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const raw = atob(padded + '='.repeat(padLen));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      out[i] = raw.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function randomNonceHex(byteLen = 12): string {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function resolveStepUpSecret(env?: Record<string, string | undefined>): string {
  const candidates = [
    env?.ADMIN_STEP_UP_SECRET,
    env?.ADMIN_JWT_SECRET,
    env?.AUTH_TOKEN_SECRET,
    env?.SESSION_SECRET,
    env?.ADMIN_PASSKEY,
    env?.ADMIN_KEY,
  ];
  for (const candidate of candidates) {
    const clean = typeof candidate === 'string' ? candidate.trim() : '';
    if (clean.length >= 8) {
      return `${DOMAIN_SEPARATOR}${clean}`;
    }
  }
  if (!ephemeralRuntimeSecret) {
    ephemeralRuntimeSecret = `${DOMAIN_SEPARATOR}ephemeral:${randomNonceHex(32)}`;
  }
  return ephemeralRuntimeSecret;
}

async function signHmacSha256(message: string, secret: string): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return new Uint8Array(sig);
}

export async function mintStepUpToken(params: {
  actor: string;
  method: AdminStepUpMethod;
  secret: string;
  ttlMs?: number;
  nowMs?: number;
}): Promise<MintedStepUpToken> {
  const nowMs = params.nowMs ?? Date.now();
  const ttlMs = Math.max(30_000, Math.min(params.ttlMs ?? ADMIN_STEP_UP_TTL_MS, 30 * 60 * 1000));
  const actor = String(params.actor || 'admin').trim().toLowerCase() || 'admin';
  const payload: AdminStepUpPayload = {
    actor,
    method: params.method,
    iat: Math.floor(nowMs / 1000),
    exp: Math.floor((nowMs + ttlMs) / 1000),
    nonce: randomNonceHex(10),
  };

  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const payloadPart = bytesToBase64Url(payloadBytes);
  const signingInput = `${TOKEN_PREFIX}.${payloadPart}`;
  const sigBytes = await signHmacSha256(signingInput, params.secret);
  const token = `${signingInput}.${bytesToBase64Url(sigBytes)}`;

  return {
    token,
    actor,
    method: params.method,
    issuedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + ttlMs).toISOString(),
    ttlSeconds: Math.floor(ttlMs / 1000),
  };
}

export async function verifyStepUpToken(
  token: string | null | undefined,
  options: {
    secret: string;
    expectedActor?: string;
    nowMs?: number;
  }
): Promise<VerifyStepUpResult> {
  const clean = String(token || '').trim();
  if (!clean) return { valid: false, reason: 'missing' };

  const parts = clean.split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) {
    return { valid: false, reason: 'malformed' };
  }

  const [, payloadPart, sigPart] = parts;
  const sigBytes = base64UrlToBytes(sigPart);
  const payloadBytes = base64UrlToBytes(payloadPart);
  if (!sigBytes || !payloadBytes) {
    return { valid: false, reason: 'malformed' };
  }

  const expectedSig = await signHmacSha256(`${TOKEN_PREFIX}.${payloadPart}`, options.secret);
  if (!constantTimeEqualBytes(sigBytes, expectedSig)) {
    return { valid: false, reason: 'invalid_signature' };
  }

  let payload: AdminStepUpPayload;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as Partial<AdminStepUpPayload>;
    if (
      typeof parsed.actor !== 'string' ||
      (parsed.method !== 'totp' && parsed.method !== 'passkey') ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.nonce !== 'string'
    ) {
      return { valid: false, reason: 'malformed' };
    }
    payload = parsed as AdminStepUpPayload;
  } catch {
    return { valid: false, reason: 'malformed' };
  }

  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  if (payload.exp <= nowSec) {
    return { valid: false, payload, reason: 'expired' };
  }

  const expectedActor = options.expectedActor?.trim().toLowerCase();
  if (
    expectedActor &&
    expectedActor !== 'admin-key' &&
    payload.actor !== 'admin-key' &&
    payload.actor !== expectedActor
  ) {
    return { valid: false, payload, reason: 'actor_mismatch' };
  }

  return { valid: true, payload };
}
