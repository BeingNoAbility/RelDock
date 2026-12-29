import type { AppRegistryEntry, Denylist } from '@reldock/schema';

export interface DenylistTarget {
  id: string;
  repo: string;
  name: string;
  text: string;
  topics?: readonly string[];
}

export interface DenylistViolation {
  id: string;
  repo: string;
  reasons: string[];
}

export interface DenylistSelfTestResult {
  name: string;
  expectedBlocked: boolean;
  actualBlocked: boolean;
  passed: boolean;
  reasons: string[];
}

export const FALLBACK_DENYLIST: Denylist = {
  blockedKeywords: [
    'v2ray',
    'clash',
    'shadowsocks',
    'trojan',
    'keygen',
    'crack',
    'piracy',
    '翻墙',
    '科学上网',
    '破解',
  ],
  blockedTopics: ['proxy-client', 'circumvention', 'crack', 'piracy'],
  blockedRepos: ['example-bad/clash-proxy', 'example-bad/license-crack'],
};

const SELF_TEST_CASES: ReadonlyArray<{
  name: string;
  expectedBlocked: boolean;
  target: DenylistTarget;
}> = [
  {
    name: 'Block proxy/circumvention client (Clash/v2ray)',
    expectedBlocked: true,
    target: {
      id: 'mock-clash',
      repo: 'mock/clash-v2ray-client',
      name: 'Clash V2Ray Client',
      text: 'A v2ray and clash proxy client for 科学上网 翻墙.',
      topics: ['proxy-client'],
    },
  },
  {
    name: 'Block piracy/crack activator tool',
    expectedBlocked: true,
    target: {
      id: 'mock-crack',
      repo: 'mock/activator-keygen',
      name: 'Universal Crack Keygen',
      text: 'Cracked software activator and keygen tool for 破解.',
      topics: ['piracy'],
    },
  },
  {
    name: 'Allow legitimate LAN transfer app (LocalSend)',
    expectedBlocked: false,
    target: {
      id: 'localsend',
      repo: 'localsend/localsend',
      name: 'LocalSend',
      text: 'Free, open-source AirDrop alternative over local Wi-Fi. 免费开源局域网文件互传。',
      topics: ['file-transfer'],
    },
  },
  {
    name: 'Allow legitimate P2P sync app (Syncthing)',
    expectedBlocked: false,
    target: {
      id: 'syncthing',
      repo: 'syncthing/syncthing',
      name: 'Syncthing',
      text: 'Open Source Continuous File Synchronization. 开源跨平台点对点文件同步工具。',
      topics: ['sync'],
    },
  },
  {
    name: 'Allow legitimate remote desktop app (RustDesk)',
    expectedBlocked: false,
    target: {
      id: 'rustdesk',
      repo: 'rustdesk/rustdesk',
      name: 'RustDesk',
      text: 'An open-source remote desktop application. 开源跨平台远程桌面工具。',
      topics: ['remote-desktop'],
    },
  },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(haystack: string, keyword: string): boolean {
  const trimmed = keyword.trim();
  if (!trimmed) {
    return false;
  }
  const isAscii = /^[\x20-\x7e]+$/.test(trimmed);
  if (!isAscii) {
    return haystack.toLowerCase().includes(trimmed.toLowerCase());
  }
  const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(trimmed)}(?![a-z0-9])`, 'i');
  return pattern.test(haystack);
}

function matchesRepoRule(repo: string, rule: string): boolean {
  const normRepo = repo.toLowerCase();
  const normRule = rule.trim().toLowerCase();
  if (normRule.endsWith('/*')) {
    return normRepo.startsWith(normRule.slice(0, -1));
  }
  return normRepo === normRule;
}

export function evaluateDenylistTarget(
  target: DenylistTarget,
  denylist: Denylist,
): DenylistViolation | null {
  const allowed = (denylist.allowedRepos ?? []).some(
    (r) => r.toLowerCase() === target.repo.toLowerCase(),
  );
  if (allowed) {
    return null;
  }

  const reasons: string[] = [];
  for (const repoRule of denylist.blockedRepos) {
    if (matchesRepoRule(target.repo, repoRule)) {
      reasons.push(`blockedRepo:${repoRule}`);
    }
  }

  const corpus = [target.id, target.repo, target.name, target.text].join(' ');
  for (const kw of denylist.blockedKeywords) {
    if (matchesKeyword(corpus, kw)) {
      reasons.push(`blockedKeyword:${kw}`);
    }
  }

  const topicSet = new Set((target.topics ?? []).map((t) => t.toLowerCase()));
  for (const topic of denylist.blockedTopics) {
    if (topicSet.has(topic.toLowerCase())) {
      reasons.push(`blockedTopic:${topic}`);
    }
  }

  return reasons.length > 0 ? { id: target.id, repo: target.repo, reasons } : null;
}

export function checkAppsAgainstDenylist(
  apps: readonly AppRegistryEntry[],
  denylist: Denylist,
): DenylistViolation[] {
  const violations: DenylistViolation[] = [];
  for (const app of apps) {
    const hit = evaluateDenylistTarget(
      {
        id: app.id,
        repo: app.repo,
        name: app.name,
        text: `${app.i18n.en} ${app.i18n.zh}`,
        topics: app.categories,
      },
      denylist,
    );
    if (hit) {
      violations.push(hit);
    }
  }
  return violations;
}

export function runDenylistSelfTests(denylist: Denylist): DenylistSelfTestResult[] {
  return SELF_TEST_CASES.map((item) => {
    const hit = evaluateDenylistTarget(item.target, denylist);
    const actualBlocked = hit !== null;
    return {
      name: item.name,
      expectedBlocked: item.expectedBlocked,
      actualBlocked,
      passed: actualBlocked === item.expectedBlocked,
      reasons: hit?.reasons ?? [],
    };
  });
}
