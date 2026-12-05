import type { ChatAttachment } from '../types';
import { resolveApiUrl } from '../config/env';
import { getWorkspaceAuthHeaders } from './workspaceAuth';

export interface RecordedVoiceClip {
  blob: Blob | null;
  mimeType: string;
  durationMs: number;
  base64DataUrl?: string;
  osTranscript?: string;
}

export interface ActiveVoiceCaptureSession {
  mode: 'media-recorder' | 'android-os' | 'web-speech';
  stop: () => Promise<RecordedVoiceClip>;
  cancel: () => void;
}

export function formatVoiceDuration(ms: number): string {
  const secs = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export async function ensureAndroidMicrophonePermission(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return false;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    return true;
  } catch {
    return false;
  }
}

export async function startCrossPlatformVoiceCapture(opts: {
  language?: string;
  onLevel?: (level: number) => void;
  onInterimTranscript?: (text: string) => void;
}): Promise<ActiveVoiceCaptureSession> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone recording is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const startedAt = Date.now();
  const mimeType =
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';

  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  let levelTimer: ReturnType<typeof setInterval> | null = null;
  let audioCtx: AudioContext | null = null;
  try {
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtxCtor && opts.onLevel) {
      audioCtx = new AudioCtxCtor();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      levelTimer = setInterval(() => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i += 1) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        opts.onLevel?.(Math.min(1, Math.sqrt(sum / buf.length) * 3));
      }, 80);
    }
  } catch {
    // Level metering is optional
  }

  const cleanup = () => {
    if (levelTimer) {
      clearInterval(levelTimer);
      levelTimer = null;
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    stream.getTracks().forEach((t) => t.stop());
  };

  recorder.start(250);

  return {
    mode: 'media-recorder',
    cancel: () => {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Ignore
      }
      cleanup();
    },
    stop: () =>
      new Promise<RecordedVoiceClip>((resolve) => {
        const finalize = async () => {
          cleanup();
          const blob = new Blob(chunks, { type: mimeType });
          const durationMs = Date.now() - startedAt;
          let base64DataUrl: string;
          try {
            base64DataUrl = await new Promise<string>((res, rej) => {
              const r = new FileReader();
              r.onload = () => res(String(r.result || ''));
              r.onerror = () => rej(new Error('Failed to encode audio'));
              r.readAsDataURL(blob);
            });
          } catch {
            base64DataUrl = '';
          }
          resolve({ blob, mimeType, durationMs, base64DataUrl });
        };

        if (recorder.state === 'inactive') {
          void finalize();
          return;
        }
        recorder.onstop = () => {
          void finalize();
        };
        recorder.stop();
      }),
  };
}

export async function transcribeVoiceClip(
  clip: RecordedVoiceClip,
  language = 'en'
): Promise<{ transcript: string; error?: string }> {
  if (clip.osTranscript?.trim()) {
    return { transcript: clip.osTranscript.trim() };
  }
  if (!clip.base64DataUrl) {
    return { transcript: '', error: 'No audio data captured.' };
  }
  try {
    const rawBase64 = clip.base64DataUrl.includes(',')
      ? clip.base64DataUrl.slice(clip.base64DataUrl.indexOf(',') + 1)
      : clip.base64DataUrl;
    const res = await fetch(resolveApiUrl('/api/transcribe'), {
      method: 'POST',
      headers: getWorkspaceAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        audioBase64: rawBase64,
        mimeType: clip.mimeType,
        language,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      transcript?: string;
      text?: string;
      error?: string;
    } | null;
    if (!res.ok) {
      return { transcript: '', error: data?.error || `HTTP ${res.status}` };
    }
    return { transcript: String(data?.transcript || data?.text || '').trim() };
  } catch (err) {
    return {
      transcript: '',
      error: err instanceof Error ? err.message : 'Transcription request failed.',
    };
  }
}

export function buildVoiceMessageAttachment(
  clip: RecordedVoiceClip,
  transcript?: string
): ChatAttachment | null {
  if (!clip.base64DataUrl) return null;
  const secs = Math.max(1, Math.round(clip.durationMs / 1000));
  return {
    name: `voice-message-${secs}s.webm`,
    mimeType: clip.mimeType || 'audio/webm',
    data: clip.base64DataUrl,
    ...(transcript ? { extractedText: transcript } : {}),
  };
}
