import type { Lang } from '../model/types';
import en from './en.json';
import { detectLang, interpolate, LANGS, STORAGE_KEY } from './lang';
import lv from './lv.json';
import ru from './ru.json';

export type MessageKey = keyof typeof ru;
const dictionaries: Record<Lang, Record<string, string>> = { ru, en, lv };

function initialLang(): Lang {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && (LANGS as readonly string[]).includes(saved)) return saved as Lang;
  return detectLang(navigator.languages ?? [navigator.language]);
}

export const i18n = $state({ lang: initialLang() });

export function setLang(lang: Lang): void {
  i18n.lang = lang;
  localStorage.setItem(STORAGE_KEY, lang);
  document.documentElement.lang = lang;
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const text = dictionaries[i18n.lang][key] ?? dictionaries.ru[key] ?? key;
  return interpolate(text, params);
}

/** For keys built at runtime (e.g. `fc.${cls}`); falls back to the key itself. */
export function tk(key: string, params?: Record<string, string | number>): string {
  return t(key as MessageKey, params);
}
