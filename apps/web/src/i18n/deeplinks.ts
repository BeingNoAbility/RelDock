import type { Locale } from './types';

export interface DeeplinkMessages {
  heading: string;
  collapsedHint: string;
  openInTool: (tool: string) => string;
  installGuideInternal: (tool: string) => string;
  installGuideExternal: (tool: string) => string;
}

const DEEPLINK_MESSAGES: Record<Locale, DeeplinkMessages> = {
  zh: {
    heading: '用装机工具打开/管理',
    collapsedHint: '支持已安装客户端一键接管安装与更新',
    openInTool: (tool) => `在 ${tool} 中打开`,
    installGuideInternal: (tool) => `未安装？前往本站下载 ${tool}`,
    installGuideExternal: (tool) => `未配置？前往 ${tool} 查看`,
  },
  en: {
    heading: 'Open in Package Manager',
    collapsedHint: 'Hand off install & updates to a local app manager',
    openInTool: (tool) => `Open in ${tool}`,
    installGuideInternal: (tool) => `Not installed? Get ${tool} on RelDock`,
    installGuideExternal: (tool) => `Not set up? View on ${tool}`,
  },
};

export function getDeeplinkMessages(locale: Locale): DeeplinkMessages {
  return DEEPLINK_MESSAGES[locale];
}
