import type { Lang } from '../model/types';

export const LANGS: readonly Lang[] = ['ru', 'en', 'lv'];
export const STORAGE_KEY = 'pd.uiLang';

/** Picks ru/en/lv from browser languages; falls back to ru. */
export function detectLang(browserLangs: readonly string[]): Lang {
  for (const tag of browserLangs) {
    const base = tag.toLowerCase().split('-')[0];
    if (base && (LANGS as readonly string[]).includes(base)) return base as Lang;
  }
  return 'ru';
}

export function interpolate(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in params ? String(params[key]) : m));
}
