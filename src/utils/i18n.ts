import { useEffect, useState } from 'react';
import { EN_DICT, type TranslationKeys } from '../locales/en';
import { BN_DICT } from '../locales/bn';
import type { AppLanguage } from '../types';
import { useAppPreferencesStore } from '../stores/useAppPreferencesStore';
import { isBanglaAppLanguage, normalizeSupportedLanguage } from './appLanguage';
import { resolveApiUrl } from '../config/env';

export type TranslationDict = Record<TranslationKeys, string>;

export { EN_DICT, type TranslationKeys };
export { APP_LANGUAGE_OPTIONS } from './appLanguage';

export type DictionaryStatus = 'ready' | 'loading' | 'partial' | 'unsaved' | 'unavailable';

export const TRANSLATIONS: Record<string, TranslationDict> = {
  en: EN_DICT,
  bn: BN_DICT,
};

const dynamicDictCache = new Map<string, TranslationDict>();
const statusByLang = new Map<string, DictionaryStatus>();
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((fn) => fn());
}

export function getTranslation(language?: AppLanguage | string | null): TranslationDict {
  const code = normalizeSupportedLanguage(language || 'en');
  if (code === 'en') return EN_DICT;
  if (isBanglaAppLanguage(code)) {
    return dynamicDictCache.get(code) || BN_DICT;
  }
  return dynamicDictCache.get(code) || EN_DICT;
}

export async function loadLanguageDictionary(language: AppLanguage | string): Promise<DictionaryStatus> {
  const code = normalizeSupportedLanguage(language);
  if (Object.prototype.hasOwnProperty.call(TRANSLATIONS, code)) {
    statusByLang.set(code, 'ready');
    notifyListeners();
    return 'ready';
  }
  if (dynamicDictCache.has(code) && statusByLang.get(code) === 'ready') {
    return 'ready';
  }

  statusByLang.set(code, 'loading');
  notifyListeners();

  try {
    const res = await fetch(resolveApiUrl(`/api/i18n/${encodeURIComponent(code)}`), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      const next: DictionaryStatus = isBanglaAppLanguage(code) ? 'ready' : 'unavailable';
      statusByLang.set(code, next);
      notifyListeners();
      return next;
    }
    const payload = (await res.json().catch(() => null)) as {
      translations?: Record<string, string>;
      status?: string;
    } | null;

    if (payload?.translations && typeof payload.translations === 'object') {
      const base = isBanglaAppLanguage(code) ? BN_DICT : EN_DICT;
      const merged = { ...base, ...payload.translations } as TranslationDict;
      dynamicDictCache.set(code, merged);
      const status: DictionaryStatus =
        payload.status === 'partial' || payload.status === 'unsaved'
          ? payload.status
          : 'ready';
      statusByLang.set(code, status);
      notifyListeners();
      return status;
    }
    const fallbackStatus: DictionaryStatus = isBanglaAppLanguage(code) ? 'ready' : 'unavailable';
    statusByLang.set(code, fallbackStatus);
    notifyListeners();
    return fallbackStatus;
  } catch {
    const fallbackStatus: DictionaryStatus = isBanglaAppLanguage(code) ? 'ready' : 'unavailable';
    statusByLang.set(code, fallbackStatus);
    notifyListeners();
    return fallbackStatus;
  }
}

export function useI18n(): {
  lang: AppLanguage;
  language: AppLanguage;
  t: TranslationDict;
  dictionaryStatus: DictionaryStatus;
} {
  const language = useAppPreferencesStore((s) => s.language);
  const [, setVersion] = useState(0);

  useEffect(() => {
    const onUpdate = () => setVersion((v) => v + 1);
    listeners.add(onUpdate);
    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  useEffect(() => {
    const norm = normalizeSupportedLanguage(language);
    if (!Object.prototype.hasOwnProperty.call(TRANSLATIONS, norm) && !statusByLang.has(norm)) {
      void loadLanguageDictionary(norm);
    }
  }, [language]);

  const norm = normalizeSupportedLanguage(language);
  const dictionaryStatus: DictionaryStatus = Object.prototype.hasOwnProperty.call(
    TRANSLATIONS,
    norm
  )
    ? 'ready'
    : statusByLang.get(norm) || 'ready';

  return {
    lang: norm,
    language: norm,
    t: getTranslation(norm),
    dictionaryStatus,
  };
}
