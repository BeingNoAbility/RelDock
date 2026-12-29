import type { PlatformNoteValue } from '@reldock/schema';
import { enMessages } from './en';
import type { Locale, Messages } from './types';
import { zhMessages } from './zh';

export type { Locale, Messages } from './types';

export const LOCALES: readonly Locale[] = ['zh', 'en'];

export function getMessages(locale: Locale): Messages {
  return locale === 'en' ? enMessages : zhMessages;
}

export function otherLocale(locale: Locale): Locale {
  return locale === 'zh' ? 'en' : 'zh';
}

export function formatDate(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso.slice(0, 10);
  }
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '—';
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function localizeNote(
  note: PlatformNoteValue | undefined,
  locale: Locale,
): string | null {
  if (!note) {
    return null;
  }
  if (typeof note === 'string') {
    return note;
  }
  return note[locale] || note.en || note.zh || null;
}

export function truncateSha256(sha256: string | null | undefined): string {
  if (!sha256) {
    return '—';
  }
  const clean = sha256.trim();
  if (clean.length <= 20) {
    return clean;
  }
  return `${clean.slice(0, 12)}…${clean.slice(-8)}`;
}
