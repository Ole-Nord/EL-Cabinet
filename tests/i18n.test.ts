import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import { detectLang, interpolate } from '../src/i18n/lang';
import lv from '../src/i18n/lv.json';
import ru from '../src/i18n/ru.json';

describe('i18n', () => {
  it('all dictionaries have the same keys', () => {
    const keys = Object.keys(ru).sort();
    expect(Object.keys(en).sort()).toEqual(keys);
    expect(Object.keys(lv).sort()).toEqual(keys);
  });
  it('detects browser language with fallback to ru', () => {
    expect(detectLang(['lv-LV', 'en'])).toBe('lv');
    expect(detectLang(['de-DE', 'en-GB'])).toBe('en');
    expect(detectLang(['de-DE'])).toBe('ru');
  });
  it('interpolates parameters', () => {
    expect(interpolate('Проект {number}', { number: '2026-001' })).toBe('Проект 2026-001');
  });
});
