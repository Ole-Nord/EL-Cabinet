import { t } from '../i18n/i18n.svelte';
import { DRAFT_PREFIX, isDraftNumber } from '../registry/numbering';

export function displayNumber(number: string): string {
  return isDraftNumber(number) ? t('project.draft', { n: number.slice(DRAFT_PREFIX.length) }) : number;
}

export function formatTime(iso: string, lang: string, seconds = false): string {
  return iso ? new Date(iso).toLocaleString(lang, { dateStyle: 'short', timeStyle: seconds ? 'medium' : 'short' }) : '';
}
