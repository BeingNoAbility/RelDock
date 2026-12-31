import type { Locale } from './types';

export function formatSimilarMatch(locale: Locale, alt: string): string {
  return locale === 'en' ? `Similar to: ${alt}` : `匹配类似：${alt}`;
}
