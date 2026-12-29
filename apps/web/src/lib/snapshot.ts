import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AppEntitySchema,
  CategoryEntrySchema,
  type AppEntity,
  type CategoryEntry,
} from '@reldock/schema';

export interface SnapshotData {
  schemaVersion: 1;
  generatedAt: string;
  categories: CategoryEntry[];
  apps: AppEntity[];
}

let cachedSnapshot: SnapshotData | null = null;

function resolveSnapshotPath(): string {
  return fileURLToPath(new URL('../../../../data/snapshot.json', import.meta.url));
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
    apps?: unknown[];
  };
  if (parsed.schemaVersion !== 1 || typeof parsed.generatedAt !== 'string') {
    throw new Error('Invalid snapshot.json header');
  }
  const categories = (parsed.categories ?? []).map((item) => CategoryEntrySchema.parse(item));
  const apps = (parsed.apps ?? []).map((item) => AppEntitySchema.parse(item));
  cachedSnapshot = {
    schemaVersion: 1,
    generatedAt: parsed.generatedAt,
    categories,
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
