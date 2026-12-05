import maleHologramImg from '../assets/images/avatar_hologram_male_1794610533388.jpg';
import type { LiveVoiceName } from '../hooks/useLiveVoiceSession';
import type { RawFaceLandmarks } from './faceAlignment';
import { safeStorage } from './safeStorage';

export type AvatarPresetId = 'male' | 'female' | 'custom';

export interface CustomFaceTraits {
  skinHex?: string;
  hairHex?: string;
  eyeHex?: string;
  lipHex?: string;
  hairStyle?: 'short' | 'medium' | 'long' | 'bun' | string;
  hasGlasses?: boolean;
  genderCue?: 'male' | 'female' | 'neutral';
  landmarks?: RawFaceLandmarks;
}

export interface AvatarPreference {
  preset: AvatarPresetId;
  customImageDataUrl?: string;
  customImageName?: string;
  customTraits?: CustomFaceTraits;
}

export interface AvatarPresetOption {
  id: Exclude<AvatarPresetId, 'custom'>;
  label: string;
  subtitle: string;
  src: string;
  imageSrc: string;
}

export const VOICE_AVATAR_SYNC_EVENT = 'supremeai:voice-avatar-sync';
const AVATAR_PREF_KEY = 'supremeai_avatar_preference_v1';
const VOICE_PREF_KEY = 'supremeai_voice_preference_v1';

export const AVATAR_PRESETS: ReadonlyArray<AvatarPresetOption> = [
  {
    id: 'male',
    label: 'Atlas (Male)',
    subtitle: '3D Holographic Assistant',
    src: maleHologramImg,
    imageSrc: maleHologramImg,
  },
  {
    id: 'female',
    label: 'Nova (Female)',
    subtitle: '3D Holographic Assistant',
    src: maleHologramImg,
    imageSrc: maleHologramImg,
  },
];

export function loadAvatarPreference(): AvatarPreference {
  try {
    const raw = safeStorage.getItem(AVATAR_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AvatarPreference>;
      if (
        parsed?.preset === 'male' ||
        parsed?.preset === 'female' ||
        parsed?.preset === 'custom'
      ) {
        return {
          preset: parsed.preset,
          customImageDataUrl:
            typeof parsed.customImageDataUrl === 'string' ? parsed.customImageDataUrl : undefined,
          customImageName:
            typeof parsed.customImageName === 'string' ? parsed.customImageName : undefined,
          customTraits: parsed.customTraits,
        };
      }
    }
  } catch {
    // Ignore storage parse failures
  }
  return { preset: 'male' };
}

export function saveAvatarPreference(pref: AvatarPreference, _syncRemote?: boolean): void {
  try {
    safeStorage.setItem(AVATAR_PREF_KEY, JSON.stringify(pref));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(VOICE_AVATAR_SYNC_EVENT));
    }
  } catch {
    // Ignore storage quota failures
  }
}

export function loadVoicePreference(): LiveVoiceName {
  const valid: LiveVoiceName[] = ['Zephyr', 'Puck', 'Kore', 'Charon', 'Fenrir'];
  const raw = safeStorage.getItem(VOICE_PREF_KEY);
  return raw && valid.includes(raw as LiveVoiceName) ? (raw as LiveVoiceName) : 'Zephyr';
}

export function saveVoicePreference(voice: LiveVoiceName, _syncRemote?: boolean): void {
  safeStorage.setItem(VOICE_PREF_KEY, voice);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(VOICE_AVATAR_SYNC_EVENT));
  }
}

export function resolveAvatarSource(pref: AvatarPreference): {
  src: string;
  isPrestyledHologram: boolean;
  label: string;
} {
  if (pref.preset === 'custom' && pref.customImageDataUrl) {
    return {
      src: pref.customImageDataUrl,
      isPrestyledHologram: false,
      label: pref.customImageName || 'Custom Avatar',
    };
  }
  const found = AVATAR_PRESETS.find((p) => p.id === pref.preset) ?? AVATAR_PRESETS[0];
  return {
    src: found.src,
    isPrestyledHologram: true,
    label: found.label,
  };
}

export async function processCustomFaceUpload(file: File): Promise<{
  dataUrl: string;
  traits: CustomFaceTraits;
}> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read uploaded image.'));
    reader.readAsDataURL(file);
  });

  return {
    dataUrl,
    traits: {
      skinHex: '#d8a684',
      hairHex: '#1b2234',
      eyeHex: '#2563eb',
      lipHex: '#b85d63',
      hairStyle: 'short',
      hasGlasses: false,
      genderCue: 'neutral',
    },
  };
}

export async function buildHologramTextures(
  src: string,
  _isPrestyledHologram = true
): Promise<{ colorCanvas: HTMLCanvasElement; depthCanvas: HTMLCanvasElement }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to load avatar image.'));
    image.src = src;
  });

  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  if (cCtx) {
    cCtx.drawImage(img, 0, 0, size, size);
  }

  const depthCanvas = document.createElement('canvas');
  depthCanvas.width = size;
  depthCanvas.height = size;
  const dCtx = depthCanvas.getContext('2d');
  if (dCtx) {
    const grad = dCtx.createRadialGradient(
      size * 0.5,
      size * 0.45,
      size * 0.05,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.65, '#999999');
    grad.addColorStop(1, '#111111');
    dCtx.fillStyle = grad;
    dCtx.fillRect(0, 0, size, size);
  }

  return { colorCanvas, depthCanvas };
}
