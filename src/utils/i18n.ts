import { useEffect, useState } from 'react';
import type { AppLanguage } from '../types';
import { EN_DICT, type TranslationKeys } from '../locales/en';
import { BN_DICT } from '../locales/bn';
import {
  APP_LANGUAGE_OPTIONS,
  isBanglaAppLanguage,
  normalizeSupportedLanguage,
} from './appLanguage';
import { useAppPreferencesStore } from '../stores/useAppPreferencesStore';
import { resolveApiUrl } from '../config/env';
import { nativeOrBrowserFetch } from '../bridge/platform';
import { safeStorage } from './safeStorage';

export { APP_LANGUAGE_OPTIONS, EN_DICT };
export type { TranslationKeys };

export type TranslationDict = Record<TranslationKeys, string>;
export type DictionaryStatus = 'ready' | 'loading' | 'partial' | 'unsaved' | 'unavailable';

export const TRANSLATIONS: Record<string, TranslationDict> = {
  en: EN_DICT,
  bn: BN_DICT,
};

const DICT_CACHE_PREFIX = 'supremeai_i18n_dict_v1_';
const statusMap = new Map<string, DictionaryStatus>([
  ['en', 'ready'],
  ['bn', 'ready'],
]);
const listeners = new Set<() => void>();
const inflightLoads = new Map<string, Promise<TranslationDict>>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function hydrateCachedDict(lang: string): TranslationDict | null {
  try {
    const raw = safeStorage.getItem(`${DICT_CACHE_PREFIX}${lang}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, string>;
    if (parsed && typeof parsed === 'object') {
      const merged: TranslationDict = { ...EN_DICT, ...parsed };
      TRANSLATIONS[lang] = merged;
      return merged;
    }
  } catch {
    // Ignore corrupt cache entries
  }
  return null;
}

export function getTranslation(lang: AppLanguage | string = 'en'): TranslationDict {
  const normalized = normalizeSupportedLanguage(lang);
  if (TRANSLATIONS[normalized]) {
    return TRANSLATIONS[normalized];
  }
  const cached = hydrateCachedDict(normalized);
  if (cached) return cached;
  if (isBanglaAppLanguage(normalized)) {
    return BN_DICT;
  }
  return EN_DICT;
}

export async function loadLanguageDictionary(lang: AppLanguage | string): Promise<TranslationDict> {
  const normalized = normalizeSupportedLanguage(lang);
  if (normalized === 'en') {
    statusMap.set('en', 'ready');
    return EN_DICT;
  }
  if (TRANSLATIONS[normalized] && statusMap.get(normalized) === 'ready') {
    return TRANSLATIONS[normalized];
  }
  const existing = inflightLoads.get(normalized);
  if (existing) return existing;

  statusMap.set(normalized, 'loading');
  notifyListeners();

  const task = (async (): Promise<TranslationDict> => {
    try {
      const res = await nativeOrBrowserFetch(
        resolveApiUrl(`/api/i18n/${encodeURIComponent(normalized)}`),
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
        }
      );
      if (!res.ok) {
        statusMap.set(normalized, isBanglaAppLanguage(normalized) ? 'partial' : 'unavailable');
        notifyListeners();
        return getTranslation(normalized);
      }
      const data = (await res.json()) as {
        translations?: Record<string, string>;
        source?: string;
      };
      if (data?.translations && typeof data.translations === 'object') {
        const base = isBanglaAppLanguage(normalized) ? BN_DICT : EN_DICT;
        const merged: TranslationDict = { ...base, ...data.translations };
        TRANSLATIONS[normalized] = merged;
        try {
          safeStorage.setItem(`${DICT_CACHE_PREFIX}${normalized}`, JSON.stringify(data.translations));
        } catch {
          // Ignore quota error
        }
        statusMap.set(
          normalized,
          data.source === 'fallback-en'
            ? 'unavailable'
            : data.source === 'database' || data.source === 'builtin'
              ? 'ready'
              : 'unsaved'
        );
        notifyListeners();
        return merged;
      }
      statusMap.set(normalized, 'unavailable');
      notifyListeners();
      return getTranslation(normalized);
    } catch {
      statusMap.set(normalized, isBanglaAppLanguage(normalized) ? 'partial' : 'unavailable');
      notifyListeners();
      return getTranslation(normalized);
    } finally {
      inflightLoads.delete(normalized);
    }
  })();

  inflightLoads.set(normalized, task);
  return task;
}

export function useI18n(): {
  lang: AppLanguage;
  t: TranslationDict;
  dictionaryStatus: DictionaryStatus;
} {
  const lang = useAppPreferencesStore((s) => s.language);
  const [, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    listeners.add(bump);
    return () => {
      listeners.delete(bump);
    };
  }, []);

  useEffect(() => {
    const normalized = normalizeSupportedLanguage(lang);
    if (normalized !== 'en' && !TRANSLATIONS[normalized]) {
      void loadLanguageDictionary(normalized);
    }
  }, [lang]);

  const normalized = normalizeSupportedLanguage(lang);
  const dictionaryStatus: DictionaryStatus =
    statusMap.get(normalized) ?? (TRANSLATIONS[normalized] ? 'ready' : 'ready');

  return {
    lang: normalized,
    t: getTranslation(normalized),
    dictionaryStatus,
  };
}
