// Translation in an explicit language, independent of the UI language: output
// documents have their own language (B10 "Язык выходных документов задаётся в проекте").
import type { Lang } from '../model/types';
import en from './en.json';
import { interpolate } from './lang';
import lv from './lv.json';
import ru from './ru.json';

const dictionaries: Record<Lang, Record<string, string>> = { ru, en, lv };

export function tr(lang: Lang, key: string, params?: Record<string, string | number>): string {
  const text = dictionaries[lang][key] ?? dictionaries.ru[key] ?? key;
  return interpolate(text, params);
}
