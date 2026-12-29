import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import {
  AppEntitySchema,
  AppRegistryListSchema,
  CategoriesSchema,
  DenylistSchema,
  RepoLockStateSchema,
  type AppEntity,
  type AppRegistryEntry,
  type CategoryEntry,
  type Denylist,
  type RepoLockState,
} from '@reldock/schema';

export interface LoadedRegistry {
  apps: AppRegistryEntry[];
  categories: CategoryEntry[];
  denylist: Denylist;
}

function readYamlFile(filePath: string): unknown {
  if (!existsSync(filePath)) {
    throw new Error(`Required registry file not found: ${filePath}`);
  }
  return YAML.parse(readFileSync(filePath, 'utf8'));
}

export function loadRegistry(rootDir: string): LoadedRegistry {
  const registryDir = join(rootDir, 'registry');
  const categories = CategoriesSchema.parse(readYamlFile(join(registryDir, 'categories.yaml')));
  const denylist = DenylistSchema.parse(readYamlFile(join(registryDir, 'denylist.yaml')));
  const apps = AppRegistryListSchema.parse(readYamlFile(join(registryDir, 'apps.yaml')));

  const categoryIds = new Set(categories.map((c) => c.id));
  for (const app of apps) {
    for (const cat of app.categories) {
      if (!categoryIds.has(cat)) {
        throw new Error(`Registry error: app "${app.id}" references unknown category "${cat}"`);
      }
    }
  }
  return { apps, categories, denylist };
}

export function loadRepoLocks(rootDir: string): RepoLockState | null {
  const locksPath = join(rootDir, 'data', 'repo-locks.json');
  if (!existsSync(locksPath)) {
    return null;
  }
  const raw: unknown = JSON.parse(readFileSync(locksPath, 'utf8'));
  return RepoLockStateSchema.parse(raw);
}

export function loadPreviousSnapshotApps(rootDir: string): Map<string, AppEntity> {
  const snapshotPath = join(rootDir, 'data', 'snapshot.json');
  const map = new Map<string, AppEntity>();
  if (!existsSync(snapshotPath)) {
    return map;
  }
  try {
    const raw = JSON.parse(readFileSync(snapshotPath, 'utf8')) as { apps?: unknown[] };
    if (!Array.isArray(raw.apps)) {
      return map;
    }
    for (const item of raw.apps) {
      const parsed = AppEntitySchema.safeParse(item);
      if (parsed.success) {
        map.set(parsed.data.id, parsed.data);
      }
    }
  } catch {
    return map;
  }
  return map;
}
