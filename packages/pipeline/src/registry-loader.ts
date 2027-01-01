import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import {
  AppEntitySchema,
  AppRegistryListSchema,
  CategoriesSchema,
  CollectionsSchema,
  DenylistSchema,
  RepoLockStateSchema,
  type AppEntity,
  type AppRegistryEntry,
  type CategoryEntry,
  type CollectionEntry,
  type Denylist,
  type RepoLockState,
} from '@reldock/schema';

export interface LoadedRegistry {
  apps: AppRegistryEntry[];
  categories: CategoryEntry[];
  denylist: Denylist;
  collections: CollectionEntry[];
  warnings: string[];
}

function readYamlFile(filePath: string): unknown {
  if (!existsSync(filePath)) {
    throw new Error(`Required registry file not found: ${filePath}`);
  }
  return YAML.parse(readFileSync(filePath, 'utf8'));
}

export function loadOptionalCollections(
  registryDir: string,
  validAppIds: ReadonlySet<string>,
): { collections: CollectionEntry[]; warnings: string[] } {
  const filePath = join(registryDir, 'collections.yaml');
  if (!existsSync(filePath)) {
    return { collections: [], warnings: [] };
  }
  const raw = YAML.parse(readFileSync(filePath, 'utf8'));
  if (raw === null || raw === undefined) {
    return { collections: [], warnings: [] };
  }
  const parsed = CollectionsSchema.parse(raw);
  const collections: CollectionEntry[] = [];
  const warnings: string[] = [];

  for (const col of parsed) {
    const validApps: string[] = [];
    const seen = new Set<string>();
    const missing: string[] = [];
    for (const appId of col.apps) {
      if (seen.has(appId)) continue;
      seen.add(appId);
      if (validAppIds.has(appId)) validApps.push(appId);
      else missing.push(appId);
    }
    if (missing.length > 0) {
      warnings.push(
        `collections.yaml: "${col.id}" skipped missing app id(s): ${missing.join(', ')}`,
      );
    }
    if (validApps.length === 0) {
      warnings.push(`collections.yaml: "${col.id}" omitted because no referenced apps exist`);
      continue;
    }
    collections.push({ ...col, apps: validApps });
  }
  return { collections, warnings };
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
  const appIds = new Set(apps.map((a) => a.id));
  const { collections, warnings } = loadOptionalCollections(registryDir, appIds);
  return { apps, categories, denylist, collections, warnings };
}

export function loadRepoLocks(rootDir: string): RepoLockState | null {
  const locksPath = join(rootDir, 'data', 'repo-locks.json');
  if (!existsSync(locksPath)) {
    return null;
  }
  const raw: unknown = JSON.parse(readFileSync(locksPath, 'utf8'));
  return RepoLockStateSchema.parse(raw);
}

function readSafeSnapshotAppsFile(filePath: string): Map<string, AppEntity> | null {
  if (!existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf8')) as { apps?: unknown[] };
    if (!Array.isArray(raw.apps)) return null;
    const map = new Map<string, AppEntity>();
    for (const item of raw.apps) {
      const parsed = AppEntitySchema.safeParse(item);
      if (parsed.success && !parsed.data.trust.frozen) {
        map.set(parsed.data.id, parsed.data);
      }
    }
    return map;
  } catch {
    return null;
  }
}

export function loadPreviousSnapshotApps(rootDir: string): Map<string, AppEntity> {
  const lastGoodPath = join(rootDir, 'data', 'last-good-snapshot.json');
  const fromLastGood = readSafeSnapshotAppsFile(lastGoodPath);
  if (fromLastGood !== null) return fromLastGood;
  const snapshotPath = join(rootDir, 'data', 'snapshot.json');
  return readSafeSnapshotAppsFile(snapshotPath) ?? new Map<string, AppEntity>();
}
