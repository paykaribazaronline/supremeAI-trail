import { safeStorage } from './safeStorage';
import { isBanglaAppLanguage, htmlLangFor } from './appLanguage';
import { googleTlForLocale, normalizeTtsLanguage, TTS_INTL_VOICES } from '../shared/ttsLanguages';

export type BanglaAccentId = 'bn-bd' | 'bn-in';

export interface TtsAudioChunk {
  audioBase64: string;
  mimeType: string;
  lang: string;
  text?: string;
}

export interface SpeechScriptSegment {
  text: string;
  lang: string;
}

export const DEFAULT_VOICE_PITCH = 1.0;
export const MIN_VOICE_PITCH = 0.7;
export const MAX_VOICE_PITCH = 1.35;
export const DEFAULT_BANGLA_ACCENT: BanglaAccentId = 'bn-bd';

const PITCH_STORAGE_KEY = 'supremeai_voice_pitch';
const ACCENT_STORAGE_KEY = 'supremeai_bangla_accent';
const MIC_GAIN_STORAGE_KEY = 'supremeai_mic_input_gain';

const BANGLISH_KEYWORDS =
  /\b(ami|tumi|apni|amra|tomra|kemon|kothay|keno|kobe|kivabe|ki\s+korbo|bhalo|valo|dhonnobad|shuvo|bangla|bangladesh|dhaka|chittagong|sylhet|rajshahi|noakhali|ekhon|hobe|korbo|korchi|bolen|bolun|dekhao|shuno|ache|nai|na\s+ki)\b/i;

export function detectBengaliOrBanglish(text: string): boolean {
  const value = String(text || '');
  if (!value.trim()) return false;
  if (/[\u0980-\u09FF]/.test(value)) return true;
  return BANGLISH_KEYWORDS.test(value);
}

export function clampVoicePitch(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_VOICE_PITCH;
  return Math.round(Math.min(MAX_VOICE_PITCH, Math.max(MIN_VOICE_PITCH, value)) * 100) / 100;
}

export function clampMicInputGain(value: number): number {
  if (!Number.isFinite(value)) return 1.0;
  return Math.round(Math.min(2.5, Math.max(0.25, value)) * 100) / 100;
}

export function normalizeBanglaAccent(raw: unknown): BanglaAccentId {
  const s = String(raw || '').trim().toLowerCase();
  return s === 'in' || s === 'kolkata' || s === 'bn-in' ? 'bn-in' : 'bn-bd';
}

export function loadVoicePitchPreference(): number {
  const raw = safeStorage.getItem(PITCH_STORAGE_KEY);
  const parsed = raw ? Number.parseFloat(raw) : Number.NaN;
  return clampVoicePitch(parsed);
}

export function saveVoicePitchPreference(pitch: number, _syncRemote = true): number {
  const clamped = clampVoicePitch(pitch);
  safeStorage.setItem(PITCH_STORAGE_KEY, String(clamped));
  return clamped;
}

export function loadBanglaAccentPreference(): BanglaAccentId {
  return normalizeBanglaAccent(safeStorage.getItem(ACCENT_STORAGE_KEY));
}

export function saveBanglaAccentPreference(accent: BanglaAccentId, _syncRemote = true): BanglaAccentId {
  const norm = normalizeBanglaAccent(accent);
  safeStorage.setItem(ACCENT_STORAGE_KEY, norm);
  return norm;
}

export function loadMicInputGainPreference(): number {
  const raw = safeStorage.getItem(MIC_GAIN_STORAGE_KEY);
  const parsed = raw ? Number.parseFloat(raw) : Number.NaN;
  return clampMicInputGain(parsed);
}

export function saveMicInputGainPreference(gain: number, _syncRemote = true): number {
  const clamped = clampMicInputGain(gain);
  safeStorage.setItem(MIC_GAIN_STORAGE_KEY, String(clamped));
  return clamped;
}

export function computeScaledRms(samples: Float32Array | number[], gain = 1.0): number {
  if (!samples || samples.length === 0) return 0;
  let sumSq = 0;
  const safeGain = clampMicInputGain(gain);
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i] * safeGain));
    sumSq += s * s;
  }
  return Math.min(1, Math.sqrt(sumSq / samples.length));
}

export function sanitizeSpeechText(raw: string): string {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#*_~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitByScriptSegments(text: string): SpeechScriptSegment[] {
  const cleaned = String(text || '').trim();
  if (!cleaned) return [];
  const chunks: SpeechScriptSegment[] = [];
  const tokenRe = /([\u0980-\u09FF][\u0980-\u09FF0-9\s।,?!'"()-]*|[^\u0980-\u09FF]+)/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(cleaned)) !== null) {
    const seg = m[0].trim();
    if (!seg) continue;
    const isBn = /[\u0980-\u09FF]/.test(seg);
    chunks.push({ text: seg, lang: isBn ? 'bn-BD' : 'en-US' });
  }
  return chunks.length > 0 ? chunks : [{ text: cleaned, lang: 'en-US' }];
}

export function chunkSpeechSegment(text: string, maxLen = 180): string[] {
  const trimmed = String(text || '').trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLen) return [trimmed];

  const pieces: string[] = [];
  const sentences = trimmed.split(/(?<=[.!?।])\s+/);
  let buf = '';
  for (const s of sentences) {
    if (!buf) {
      if (s.length <= maxLen) {
        buf = s;
      } else {
        for (let i = 0; i < s.length; i += maxLen) {
          pieces.push(s.slice(i, i + maxLen).trim());
        }
      }
    } else if (buf.length + 1 + s.length <= maxLen) {
      buf = `${buf} ${s}`;
    } else {
      pieces.push(buf);
      buf = s;
    }
  }
  if (buf) pieces.push(buf);
  return pieces.filter(Boolean);
}

export function voicePitchToSsml(pitch: number): string {
  const clamped = clampVoicePitch(pitch);
  const deltaPct = Math.round((clamped - 1.0) * 50);
  return deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`;
}

export function resolveEdgeNeuralVoice(
  text: string,
  voicePersona = 'Zephyr',
  language = 'en',
  accent: BanglaAccentId = DEFAULT_BANGLA_ACCENT
): { voice: string; lang: string } {
  const hasBengali = /[\u0980-\u09FF]/.test(text);
  const malePersonas = new Set(['Puck', 'Charon', 'Fenrir']);
  const isMale = malePersonas.has(voicePersona);
  const normLang = normalizeTtsLanguage(language);

  if (hasBengali || isBanglaAppLanguage(normLang)) {
    const normAccent = normalizeBanglaAccent(accent);
    if (normAccent === 'bn-in') {
      return {
        voice: isMale ? 'bn-IN-BashkarNeural' : 'bn-IN-TanishaaNeural',
        lang: 'bn-IN',
      };
    }
    return {
      voice: isMale ? 'bn-BD-PradeepNeural' : 'bn-BD-NabanitaNeural',
      lang: 'bn-BD',
    };
  }

  const intlVoice = TTS_INTL_VOICES[normLang as keyof typeof TTS_INTL_VOICES];
  if (intlVoice) {
    return {
      voice: isMale ? intlVoice.male : intlVoice.female,
      lang: intlVoice.lang,
    };
  }

  return {
    voice: isMale ? 'en-US-AndrewNeural' : 'en-US-AriaNeural',
    lang: 'en-US',
  };
}

export function buildBanglaSpeechStylePrompt(opts: {
  pitch: number;
  accent: BanglaAccentId;
  hasBengali: boolean;
  hasLatin: boolean;
  language?: string;
}): string {
  const accentLabel =
    normalizeBanglaAccent(opts.accent) === 'bn-in'
      ? 'West Bengal / Kolkata Bengali'
      : 'Bangladeshi / Dhaka Bengali';
  if (opts.hasBengali && opts.hasLatin) {
    return `Speak naturally in ${accentLabel} with smooth code-switching for English terms.`;
  }
  if (opts.hasBengali) {
    return `Speak clearly and naturally in ${accentLabel}.`;
  }
  return `Speak clearly and naturally in ${htmlLangFor(opts.language || 'en')}.`;
}

export function pickNativeSpeechVoice(
  voices: SpeechSynthesisVoice[],
  targetLang: string,
  voicePersona = 'Zephyr',
  accent: BanglaAccentId = DEFAULT_BANGLA_ACCENT
): SpeechSynthesisVoice | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const lowerTarget = targetLang.toLowerCase();
  const baseLang = lowerTarget.split('-')[0];
  const exact = voices.filter((v) => v.lang.toLowerCase() === lowerTarget);
  const family = voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang));
  const candidates = exact.length > 0 ? exact : family;
  if (candidates.length === 0) return null;

  const preferBd = normalizeBanglaAccent(accent) === 'bn-bd';
  if (isBanglaAppLanguage(baseLang)) {
    const regionHit = candidates.find((v) =>
      v.lang.toLowerCase().includes(preferBd ? 'bd' : 'in')
    );
    if (regionHit) return regionHit;
  }

  const malePersonas = new Set(['Puck', 'Charon', 'Fenrir']);
  const wantMale = malePersonas.has(voicePersona);
  const personaMatch = candidates.find((v) =>
    wantMale
      ? /male|david|andrew|guy|pradeep|bashkar/i.test(v.name)
      : /female|aria|jenny|zira|samantha|nabanita|tanishaa/i.test(v.name)
  );
  return personaMatch || candidates[0];
}

export function resolveSpeechUtteranceTarget(
  text: string,
  segmentLang?: string,
  activeLanguage = 'en',
  voices: SpeechSynthesisVoice[] = [],
  voicePersona = 'Zephyr',
  accent: BanglaAccentId = DEFAULT_BANGLA_ACCENT
): {
  lang: string;
  targetScriptLang: string;
  tl: string;
  voice: SpeechSynthesisVoice | null;
} {
  const hasBengali = /[\u0980-\u09FF]/.test(text);
  const isBn = hasBengali || segmentLang?.toLowerCase().startsWith('bn') || isBanglaAppLanguage(activeLanguage);
  if (isBn) {
    const locale = normalizeBanglaAccent(accent) === 'bn-in' ? 'bn-IN' : 'bn-BD';
    const voice = pickNativeSpeechVoice(voices, locale, voicePersona, accent);
    return {
      lang: voice?.lang || locale,
      targetScriptLang: 'bn-BD',
      tl: googleTlForLocale(locale),
      voice,
    };
  }

  const norm = normalizeTtsLanguage(activeLanguage);
  const intl = TTS_INTL_VOICES[norm as keyof typeof TTS_INTL_VOICES];
  const locale = intl?.lang || segmentLang || 'en-US';
  const voice = pickNativeSpeechVoice(voices, locale, voicePersona, accent);
  return {
    lang: voice?.lang || locale,
    targetScriptLang: locale,
    tl: googleTlForLocale(locale),
    voice,
  };
}

export function buildClientDirectTtsUrl(text: string, lang = 'en-US'): string {
  const tl = googleTlForLocale(lang);
  return `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text.slice(0, 200))}`;
}
