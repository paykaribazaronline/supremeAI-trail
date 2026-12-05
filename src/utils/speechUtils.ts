import {
  TTS_INTL_VOICES,
  googleTlForLocale,
  isIntlTtsLanguage,
  normalizeTtsLanguage,
} from '../shared/ttsLanguages';
import { isBanglaAppLanguage } from './appLanguage';
import { safeStorage } from './safeStorage';

export type BanglaAccentId = 'bn-bd' | 'bn-in';

export interface TtsAudioChunk {
  audioBase64: string;
  mimeType: string;
  lang: string;
}

export const DEFAULT_VOICE_PITCH = 1.0;
export const MIN_VOICE_PITCH = 0.7;
export const MAX_VOICE_PITCH = 1.35;
export const DEFAULT_BANGLA_ACCENT: BanglaAccentId = 'bn-bd';

const VOICE_PITCH_KEY = 'supremeai_voice_pitch_v1';
const BANGLA_ACCENT_KEY = 'supremeai_bangla_accent_v1';
const MIC_GAIN_KEY = 'supremeai_mic_input_gain_v1';
const SETTINGS_STORAGE_KEY = 'supremeai_studio_user_settings';
const TTS_CONFIG_STORAGE_KEY = 'supremeai_global_tts_config_v1';

const FEMALE_PERSONAS = new Set(['kore', 'zephyr', 'aoede']);

export function clampVoicePitch(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_VOICE_PITCH;
  return Math.round(Math.max(MIN_VOICE_PITCH, Math.min(MAX_VOICE_PITCH, num)) * 100) / 100;
}

export function clampMicInputGain(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 1.0;
  return Math.round(Math.max(0.2, Math.min(3.0, num)) * 100) / 100;
}

export function normalizeBanglaAccent(raw: unknown): BanglaAccentId {
  const v = String(raw || '').trim().toLowerCase();
  return v === 'bn-in' || v === 'in' || v === 'kolkata' ? 'bn-in' : 'bn-bd';
}

export function loadVoicePitchPreference(): number {
  return clampVoicePitch(safeStorage.getItem(VOICE_PITCH_KEY) ?? DEFAULT_VOICE_PITCH);
}

export function saveVoicePitchPreference(pitch: number): number {
  const safe = clampVoicePitch(pitch);
  safeStorage.setItem(VOICE_PITCH_KEY, String(safe));
  return safe;
}

export function loadBanglaAccentPreference(): BanglaAccentId {
  return normalizeBanglaAccent(safeStorage.getItem(BANGLA_ACCENT_KEY) ?? DEFAULT_BANGLA_ACCENT);
}

export function saveBanglaAccentPreference(accent: BanglaAccentId): BanglaAccentId {
  const safe = normalizeBanglaAccent(accent);
  safeStorage.setItem(BANGLA_ACCENT_KEY, safe);
  return safe;
}

export function loadMicInputGainPreference(): number {
  return clampMicInputGain(safeStorage.getItem(MIC_GAIN_KEY) ?? 1.0);
}

export function saveMicInputGainPreference(gain: number): number {
  const safe = clampMicInputGain(gain);
  safeStorage.setItem(MIC_GAIN_KEY, String(safe));
  return safe;
}

export function computeScaledRms(samples: Float32Array, gain = 1.0): number {
  if (!samples || samples.length === 0) return 0;
  const safeGain = clampMicInputGain(gain);
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = Math.max(-1, Math.min(1, samples[i] * safeGain));
    sumSq += v * v;
  }
  return Math.min(1, Math.sqrt(sumSq / samples.length));
}

export function detectBengaliOrBanglish(text: string): boolean {
  const sample = String(text || '');
  if (/[\u0980-\u09FF]/.test(sample)) return true;
  const banglishWords =
    /\b(ami|tumi|apni|kemon|acho|achen|bhalo|valo|dhonnobad|shukriya|bangla|kotha|bolen|korbo|korte|parbo|hobe|hoyeche|asche|taka|bhai|apu|assalamu|alaikum|ki|koro|korcho|thakbo|ekhon|tomar|amar|apnar)\b/i;
  const matches = sample.match(new RegExp(banglishWords.source, 'gi'));
  return Boolean(matches && matches.length >= 2);
}

export function sanitizeSpeechText(text: string): string {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~]+/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitByScriptSegments(text: string): Array<{ text: string; lang: string }> {
  const clean = sanitizeSpeechText(text);
  if (!clean) return [];
  const segments: Array<{ text: string; lang: string }> = [];
  let currentText = '';
  let currentLang: string | null = null;

  for (const token of clean.split(/(\s+)/)) {
    if (!token) continue;
    if (/^\s+$/.test(token)) {
      currentText += token;
      continue;
    }
    const isBn = /[\u0980-\u09FF]/.test(token);
    const nextLang = isBn ? 'bn-BD' : 'en-US';
    if (currentLang && currentLang !== nextLang && currentText.trim()) {
      segments.push({ text: currentText.trim(), lang: currentLang });
      currentText = token;
      currentLang = nextLang;
    } else {
      currentText += token;
      currentLang = currentLang ?? nextLang;
    }
  }
  if (currentText.trim()) {
    segments.push({ text: currentText.trim(), lang: currentLang ?? 'en-US' });
  }
  return segments;
}

export function chunkSpeechSegment(text: string, maxChars = 175): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  const sentences = clean.split(/(?<=[.!?।])\s+/);
  let current = '';

  for (const sentence of sentences) {
    if (!sentence) continue;
    if ((current ? `${current} ${sentence}` : sentence).length <= maxChars) {
      current = current ? `${current} ${sentence}` : sentence;
    } else {
      if (current) {
        chunks.push(current);
        current = '';
      }
      if (sentence.length <= maxChars) {
        current = sentence;
      } else {
        const words = sentence.split(/\s+/);
        for (const word of words) {
          if ((current ? `${current} ${word}` : word).length <= maxChars) {
            current = current ? `${current} ${word}` : word;
          } else {
            if (current) chunks.push(current);
            current = word.slice(0, maxChars);
          }
        }
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function voicePitchToSsml(pitch: number): string {
  const safe = clampVoicePitch(pitch);
  const deltaHz = Math.round((safe - 1.0) * 40);
  return `${deltaHz >= 0 ? '+' : ''}${deltaHz}Hz`;
}

export function buildBanglaSpeechStylePrompt(opts: {
  pitch?: number;
  accent?: BanglaAccentId;
  hasBengali?: boolean;
  hasLatin?: boolean;
  language?: string;
}): string {
  const accent = normalizeBanglaAccent(opts.accent);
  const region = accent === 'bn-in' ? 'Kolkata Bengali' : 'Bangladeshi Dhaka Bengali';
  const bilingualNote = opts.hasLatin ? ' Pronounce English terms naturally.' : '';
  return `Speak clearly and warmly in natural ${region} cadence.${bilingualNote}`;
}

export function resolveEdgeNeuralVoice(
  text: string,
  voicePersona = 'Zephyr',
  language?: string,
  accent: BanglaAccentId = DEFAULT_BANGLA_ACCENT
): { voice: string; lang: string } {
  const isFemale = FEMALE_PERSONAS.has(String(voicePersona || '').toLowerCase());
  const normalizedLang = normalizeTtsLanguage(language);
  const hasBengaliScript = /[\u0980-\u09FF]/.test(text || '');

  if (hasBengaliScript || isBanglaAppLanguage(language || '') || normalizedLang === 'bn') {
    const safeAccent = normalizeBanglaAccent(accent);
    if (safeAccent === 'bn-in') {
      return {
        voice: isFemale ? 'bn-IN-TanishaaNeural' : 'bn-IN-BashkarNeural',
        lang: 'bn-IN',
      };
    }
    return {
      voice: isFemale ? 'bn-BD-NabanitaNeural' : 'bn-BD-PradeepNeural',
      lang: 'bn-BD',
    };
  }

  if (isIntlTtsLanguage(normalizedLang)) {
    const entry = TTS_INTL_VOICES[normalizedLang];
    if (entry) {
      return {
        voice: isFemale ? entry.female : entry.male,
        lang: entry.lang,
      };
    }
  }

  return {
    voice: isFemale ? 'en-US-AriaNeural' : 'en-US-GuyNeural',
    lang: 'en-US',
  };
}

export function buildClientDirectTtsUrl(text: string, locale = 'en-US'): string {
  const tl = googleTlForLocale(locale);
  const q = encodeURIComponent(String(text || '').slice(0, 180));
  return `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}&q=${q}`;
}

export function pickNativeSpeechVoice(
  voices: ReadonlyArray<SpeechSynthesisVoice>,
  locale: string,
  voicePersona?: string,
  accent?: BanglaAccentId
): SpeechSynthesisVoice | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const targetLocale = String(locale || 'en-US').toLowerCase();
  const baseLang = targetLocale.split('-')[0];
  const preferredAccent = accent ? normalizeBanglaAccent(accent) : null;
  const preferFemale = FEMALE_PERSONAS.has(String(voicePersona || '').toLowerCase());

  const exact = voices.filter((v) => v.lang.toLowerCase() === (preferredAccent || targetLocale));
  const candidates =
    exact.length > 0
      ? exact
      : voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang));
  if (candidates.length === 0) return null;

  const genderHint = candidates.find((v) =>
    preferFemale
      ? /female|nabanita|tanishaa|aria|jenny|samantha|google/i.test(v.name)
      : /male|pradeep|bashkar|guy|david|daniel/i.test(v.name)
  );
  return genderHint ?? candidates[0];
}

export function resolveSpeechUtteranceTarget(
  text: string,
  segmentLang: string | undefined,
  appLanguage: string,
  voices: ReadonlyArray<SpeechSynthesisVoice> = [],
  voicePersona?: string,
  accent: BanglaAccentId = DEFAULT_BANGLA_ACCENT
): { lang: string; voice: SpeechSynthesisVoice | null } {
  const hasBengali = /[\u0980-\u09FF]/.test(text || '');
  let locale: string;
  if (hasBengali || (segmentLang && segmentLang.toLowerCase().startsWith('bn'))) {
    locale = normalizeBanglaAccent(accent) === 'bn-in' ? 'bn-IN' : 'bn-BD';
  } else if (isIntlTtsLanguage(appLanguage)) {
    const intl = TTS_INTL_VOICES[normalizeTtsLanguage(appLanguage)];
    locale = intl?.lang || 'en-US';
  } else if (segmentLang) {
    locale = segmentLang;
  } else if (isBanglaAppLanguage(appLanguage)) {
    locale = normalizeBanglaAccent(accent) === 'bn-in' ? 'bn-IN' : 'bn-BD';
  } else {
    locale = 'en-US';
  }

  return {
    lang: locale,
    voice: pickNativeSpeechVoice(voices, locale, voicePersona, accent),
  };
}

export function buildVoiceTtsSyncSnapshotFromStorage(overrides?: {
  language?: string;
  voicePersona?: string;
  pitch?: number;
  banglaAccent?: BanglaAccentId;
  micInputGain?: number;
}): {
  language: string;
  voicePersona: string;
  pitch: number;
  banglaAccent: BanglaAccentId;
  micInputGain: number;
} {
  let storedLanguage = 'en';
  let storedVoice = 'Zephyr';
  try {
    const rawSettings = safeStorage.getItem(SETTINGS_STORAGE_KEY);
    if (rawSettings) {
      const parsed = JSON.parse(rawSettings) as { language?: unknown };
      if (typeof parsed?.language === 'string' && parsed.language.trim()) {
        storedLanguage = parsed.language.trim();
      }
    }
    const rawTts = safeStorage.getItem(TTS_CONFIG_STORAGE_KEY);
    if (rawTts) {
      const parsed = JSON.parse(rawTts) as { voicePersona?: unknown; language?: unknown };
      if (typeof parsed?.voicePersona === 'string' && parsed.voicePersona.trim()) {
        storedVoice = parsed.voicePersona.trim();
      }
      if (typeof parsed?.language === 'string' && parsed.language.trim()) {
        storedLanguage = parsed.language.trim();
      }
    }
  } catch {
    // Ignore storage read errors
  }

  return {
    language: overrides?.language?.trim() || storedLanguage,
    voicePersona: overrides?.voicePersona?.trim() || storedVoice,
    pitch: clampVoicePitch(overrides?.pitch ?? loadVoicePitchPreference()),
    banglaAccent: normalizeBanglaAccent(overrides?.banglaAccent ?? loadBanglaAccentPreference()),
    micInputGain: clampMicInputGain(overrides?.micInputGain ?? loadMicInputGainPreference()),
  };
}
