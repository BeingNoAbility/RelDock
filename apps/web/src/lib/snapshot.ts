import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AppEntitySchema,
  CategoryEntrySchema,
  CollectionEntrySchema,
  type AppEntity,
  type CategoryEntry,
  type CollectionEntry,
} from '@reldock/schema';

export interface SnapshotData {
  schemaVersion: 1;
  generatedAt: string;
  categories: CategoryEntry[];
  collections: CollectionEntry[];
  apps: AppEntity[];
}

let cachedSnapshot: SnapshotData | null = null;

function resolveSnapshotPath(): string {
  return fileURLToPath(new URL('../../../../data/snapshot.json', import.meta.url));
}

function parseValidCollections(
  rawCollections: unknown,
  validAppIds: ReadonlySet<string>,
): CollectionEntry[] {
  if (!Array.isArray(rawCollections)) {
    return [];
  }
  const out: CollectionEntry[] = [];
  for (const item of rawCollections) {
    const parsed = CollectionEntrySchema.safeParse(item);
    if (!parsed.success) continue;
    const filteredApps = parsed.data.apps.filter((id) => validAppIds.has(id));
    if (filteredApps.length > 0) {
      out.push({ ...parsed.data, apps: filteredApps });
    }
  }
  return out;
}

export function getSnapshotData(): SnapshotData {
  if (cachedSnapshot) {
    return cachedSnapshot;
  }
  const raw = readFileSync(resolveSnapshotPath(), 'utf-8');
  const parsed = JSON.parse(raw) as {
    schemaVersion?: unknown;
    generatedAt?: unknown;
    categories?: unknown[];
    collections?: unknown[];
    apps?: unknown[];
  };
  if (parsed.schemaVersion !== 1 || typeof parsed.generatedAt !== 'string') {
    throw new Error('Invalid snapshot.json header');
  }
  const categories = (parsed.categories ?? []).map((item) => CategoryEntrySchema.parse(item));
  const apps = (parsed.apps ?? []).map((item) => AppEntitySchema.parse(item));
  const collections = parseValidCollections(
    parsed.collections,
    new Set(apps.map((app) => app.id)),
  );
  cachedSnapshot = {
    schemaVersion: 1,
    generatedAt: parsed.generatedAt,
    categories,
    collections,
    apps,
  };
  return cachedSnapshot;
}

export function getAllApps(): readonly AppEntity[] {
  return getSnapshotData().apps;
}

export function getAppById(id: string): AppEntity | undefined {
  return getSnapshotData().apps.find((app) => app.id === id);
}

export function getCategories(): readonly CategoryEntry[] {
  return getSnapshotData().categories;
}

export function getCollections(): readonly CollectionEntry[] {
  return getSnapshotData().collections;
}
