import type { Locale } from './types';

export interface PwaMessages {
  installBtn: string;
  iosGuide: string;
  iosDismiss: string;
}

const PWA_MESSAGES: Record<Locale, PwaMessages> = {
  zh: {
    installBtn: '安装应用',
    iosGuide: '在 Safari 底部点击「分享」图标，再选择「添加到主屏幕」即可像应用一样打开。',
    iosDismiss: '知道了',
  },
  en: {
    installBtn: 'Install App',
    iosGuide: 'In Safari, tap Share, then choose Add to Home Screen.',
    iosDismiss: 'Got it',
  },
};

export function getPwaMessages(locale: Locale): PwaMessages {
  return locale === 'en' ? PWA_MESSAGES.en : PWA_MESSAGES.zh;
}
