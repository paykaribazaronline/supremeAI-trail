import type { LiveVoiceName } from '../hooks/useLiveVoiceSession';
import type { FaceLandmarks } from './faceAlignment';
import { safeStorage } from './safeStorage';
import maleHologramImg from '../assets/images/avatar_hologram_male_1794610533388.jpg';

export type AvatarPresetId = 'female' | 'male' | 'custom';

export interface CustomFaceTraits {
  skinHex?: string;
  hairHex?: string;
  eyeHex?: string;
  lipHex?: string;
  hairStyle?: 'short' | 'medium' | 'long' | 'bun' | 'wavy';
  genderCue?: 'female' | 'male' | 'neutral';
  genderPresentation?: 'female' | 'male' | 'neutral';
  hasBeard?: boolean;
  hasGlasses?: boolean;
  landmarks?: FaceLandmarks;
}

export interface AvatarPreference {
  preset: AvatarPresetId;
  customImageDataUrl: string | null;
  customImageName?: string;
  customTraits?: CustomFaceTraits;
}

export interface AvatarPresetDefinition {
  id: 'female' | 'male';
  label: string;
  subtitle: string;
  description: string;
  imageSrc: string;
  previewSrc: string;
}

export const VOICE_AVATAR_SYNC_EVENT = 'supremeai:voice-avatar-sync';
const AVATAR_PREF_STORAGE_KEY = 'supremeai_avatar_preference_v1';
const VOICE_PREF_STORAGE_KEY = 'supremeai_voice_persona_v1';

export const AVATAR_PRESETS: AvatarPresetDefinition[] = [
  {
    id: 'female',
    label: 'Aria (3D Studio)',
    subtitle: 'Natural lip-sync & expressive gaze',
    description: 'Articulated 3D studio avatar with natural lip-sync and gaze.',
    imageSrc: maleHologramImg,
    previewSrc: maleHologramImg,
  },
  {
    id: 'male',
    label: 'Atlas (3D Studio)',
    subtitle: 'Hologram rig with brow & jaw tracking',
    description: 'Articulated 3D male hologram rig with expressive brow and jaw tracking.',
    imageSrc: maleHologramImg,
    previewSrc: maleHologramImg,
  },
];

export function loadAvatarPreference(): AvatarPreference {
  try {
    const raw = safeStorage.getItem(AVATAR_PREF_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AvatarPreference>;
      const preset: AvatarPresetId =
        parsed.preset === 'male' || parsed.preset === 'custom' ? parsed.preset : 'female';
      return {
        preset,
        customImageDataUrl:
          typeof parsed.customImageDataUrl === 'string' ? parsed.customImageDataUrl : null,
        customImageName:
          typeof parsed.customImageName === 'string' ? parsed.customImageName : undefined,
        customTraits:
          parsed.customTraits && typeof parsed.customTraits === 'object'
            ? parsed.customTraits
            : undefined,
      };
    }
  } catch {
    // Ignore storage parse error
  }
  return { preset: 'female', customImageDataUrl: null };
}

export function saveAvatarPreference(pref: AvatarPreference, _syncRemote = true): void {
  try {
    safeStorage.setItem(AVATAR_PREF_STORAGE_KEY, JSON.stringify(pref));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(VOICE_AVATAR_SYNC_EVENT, { detail: pref }));
    }
  } catch {
    // Ignore storage error
  }
}

const VALID_VOICES: LiveVoiceName[] = ['Zephyr', 'Puck', 'Kore', 'Charon', 'Fenrir'];

export function loadVoicePreference(): LiveVoiceName {
  const saved = safeStorage.getItem(VOICE_PREF_STORAGE_KEY);
  return saved && VALID_VOICES.includes(saved as LiveVoiceName)
    ? (saved as LiveVoiceName)
    : 'Zephyr';
}

export function saveVoicePreference(voice: LiveVoiceName, _syncRemote = true): void {
  const safe: LiveVoiceName = VALID_VOICES.includes(voice) ? voice : 'Zephyr';
  safeStorage.setItem(VOICE_PREF_STORAGE_KEY, safe);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(VOICE_AVATAR_SYNC_EVENT, { detail: { voice: safe } }));
  }
}

export function resolveAvatarSource(pref: AvatarPreference): {
  src: string;
  isCustom: boolean;
  isPrestyledHologram: boolean;
  preset: AvatarPresetId;
} {
  if (pref.preset === 'custom' && pref.customImageDataUrl) {
    return {
      src: pref.customImageDataUrl,
      isCustom: true,
      isPrestyledHologram: false,
      preset: 'custom',
    };
  }
  return {
    src: maleHologramImg,
    isCustom: false,
    isPrestyledHologram: true,
    preset: pref.preset === 'male' ? 'male' : 'female',
  };
}

export async function processCustomFaceUpload(file: File): Promise<{
  dataUrl: string;
  traits: CustomFaceTraits;
}> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a valid image file (PNG, JPG, or WebP).');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  return {
    dataUrl,
    traits: {
      skinHex: '#e8bfa7',
      hairHex: '#1f2937',
      eyeHex: '#334155',
      genderCue: 'neutral',
      genderPresentation: 'neutral',
      landmarks: {
        leftEye: [0.41, 0.56, 0.055, 0.028],
        rightEye: [0.59, 0.56, 0.055, 0.028],
        mouth: [0.5, 0.36, 0.075, 0.032],
      },
    },
  };
}

export async function buildHologramTextures(
  avatarSrc: string,
  _isPrestyledHologram = false
): Promise<{
  colorCanvas: HTMLCanvasElement;
  depthCanvas: HTMLCanvasElement;
}> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load avatar texture source.'));
    el.src = avatarSrc;
  });

  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const colorCtx = colorCanvas.getContext('2d');
  if (colorCtx) {
    const scale = Math.max(size / (img.width || size), size / (img.height || size));
    const dw = (img.width || size) * scale;
    const dh = (img.height || size) * scale;
    colorCtx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
  }

  const depthCanvas = document.createElement('canvas');
  depthCanvas.width = size;
  depthCanvas.height = size;
  const depthCtx = depthCanvas.getContext('2d');
  if (depthCtx) {
    const grad = depthCtx.createRadialGradient(size * 0.5, size * 0.48, 20, size * 0.5, size * 0.5, size * 0.48);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.65, '#888888');
    grad.addColorStop(1, '#111111');
    depthCtx.fillStyle = grad;
    depthCtx.fillRect(0, 0, size, size);
  }

  return { colorCanvas, depthCanvas };
}
