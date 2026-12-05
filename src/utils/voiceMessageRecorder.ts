import type { AppLanguage, ChatAttachment } from '../types';
import { resolveApiUrl } from '../config/env';
import { nativeOrBrowserFetch } from '../bridge/platform';
import { isBanglaAppLanguage } from './appLanguage';
import { getWorkspaceAuthHeaders } from './workspaceAuth';

export interface RecordedVoiceClip {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  base64DataUrl: string;
  interimTranscript?: string;
}

export interface ActiveVoiceCaptureSession {
  mode: 'media-recorder' | 'android-os' | 'web-speech';
  stop: () => Promise<RecordedVoiceClip>;
  cancel: () => void;
}

export function formatVoiceDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function resolveSpeechLocaleTag(language?: AppLanguage | string): string {
  const raw = String(language || 'en').trim().toLowerCase();
  if (isBanglaAppLanguage(raw)) return 'bn-BD';
  const map: Record<string, string> = {
    en: 'en-US',
    es: 'es-ES',
    fr: 'fr-FR',
    ar: 'ar-SA',
    hi: 'hi-IN',
    zh: 'zh-CN',
    ja: 'ja-JP',
    de: 'de-DE',
    pt: 'pt-BR',
  };
  return map[raw] || 'en-US';
}

export function pickSupportedVoiceMimeType(): string {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    }
  }
  return 'audio/webm';
}

export async function ensureAndroidMicrophonePermission(): Promise<boolean> {
  try {
    const win = window as unknown as {
      __TAURI_INTERNALS__?: unknown;
      AndroidBridge?: { requestMicrophonePermission?: () => Promise<boolean> | boolean };
    };
    if (win.AndroidBridge?.requestMicrophonePermission) {
      return Boolean(await win.AndroidBridge.requestMicrophonePermission());
    }
    return true;
  } catch {
    return true;
  }
}

export async function runAndroidOsVoiceRecognition(_language?: AppLanguage | string): Promise<string> {
  return '';
}

export async function startCrossPlatformVoiceCapture(opts: {
  language?: AppLanguage | string;
  onLevel?: (level: number) => void;
  onInterimTranscript?: (text: string) => void;
}): Promise<ActiveVoiceCaptureSession> {
  await ensureAndroidMicrophonePermission();
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone capture is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = pickSupportedVoiceMimeType();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: BlobPart[] = [];
  const startedAt = Date.now();
  let stopped = false;

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  let rafId: number | null = null;
  let audioCtx: AudioContext | null = null;
  if (opts.onLevel && typeof AudioContext !== 'undefined') {
    try {
      audioCtx = new AudioContext();
      const src = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const tick = () => {
        if (stopped) return;
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
        opts.onLevel?.(Math.min(1, Math.sqrt(sum / buf.length) * 3));
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      // Non-fatal level meter failure
    }
  }

  const cleanup = () => {
    stopped = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    stream.getTracks().forEach((t) => t.stop());
  };

  recorder.start(250);

  return {
    mode: 'media-recorder',
    cancel() {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Ignore
      }
      cleanup();
    },
    stop(): Promise<RecordedVoiceClip> {
      return new Promise<RecordedVoiceClip>((resolve) => {
        const finalize = async () => {
          cleanup();
          const blob = new Blob(chunks, { type: mimeType });
          const base64DataUrl = await new Promise<string>((res) => {
            const reader = new FileReader();
            reader.onload = () => res(String(reader.result || ''));
            reader.onerror = () => res('');
            reader.readAsDataURL(blob);
          });
          resolve({
            blob,
            mimeType,
            durationMs: Date.now() - startedAt,
            base64DataUrl,
          });
        };

        if (recorder.state === 'inactive') {
          void finalize();
          return;
        }
        recorder.onstop = () => {
          void finalize();
        };
        recorder.stop();
      });
    },
  };
}

export async function transcribeVoiceClip(
  clip: RecordedVoiceClip,
  language?: AppLanguage | string
): Promise<{ transcript: string; error?: string }> {
  if (!clip.base64DataUrl) {
    return { transcript: clip.interimTranscript || '', error: 'Empty audio recording.' };
  }
  try {
    const res = await nativeOrBrowserFetch(resolveApiUrl('/api/transcribe'), {
      method: 'POST',
      headers: getWorkspaceAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        audioDataUrl: clip.base64DataUrl,
        mimeType: clip.mimeType,
        language: resolveSpeechLocaleTag(language),
      }),
    });
    if (!res.ok) {
      return { transcript: clip.interimTranscript || '', error: `Transcription HTTP ${res.status}` };
    }
    const data = (await res.json()) as { text?: string; transcript?: string };
    const text = String(data.text || data.transcript || clip.interimTranscript || '').trim();
    return { transcript: text };
  } catch (err) {
    return {
      transcript: clip.interimTranscript || '',
      error: err instanceof Error ? err.message : 'Transcription unavailable.',
    };
  }
}

export function buildVoiceMessageAttachment(
  clip: RecordedVoiceClip,
  transcript?: string
): ChatAttachment | null {
  if (!clip.base64DataUrl) return null;
  const ext = clip.mimeType.includes('mp4') ? 'm4a' : clip.mimeType.includes('ogg') ? 'ogg' : 'webm';
  return {
    name: `voice-message-${Date.now()}.${ext}`,
    mimeType: clip.mimeType.split(';')[0] || 'audio/webm',
    data: clip.base64DataUrl,
    size: clip.blob.size,
    ...(transcript ? { transcript } : {}),
  } as ChatAttachment;
}
