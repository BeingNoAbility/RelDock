import { existsSync, readFileSync } from 'node:fs';
import YAML from 'yaml';
import {
  AppRegistryListSchema,
  CategoriesSchema,
  CollectionsSchema,
  DenylistSchema,
  type AppRegistryEntry,
  type CategoryEntry,
  type Denylist,
} from '@reldock/schema';
import { FALLBACK_DENYLIST } from './denylist-check.js';

function loadYamlIfExists(filePath: string): { exists: boolean; data?: unknown; error?: string } {
  if (!existsSync(filePath)) return { exists: false };
  try {
    return { exists: true, data: YAML.parse(readFileSync(filePath, 'utf8')) };
  } catch (err) {
    return { exists: true, error: `${filePath}: ${(err as Error).message}` };
  }
}

export function validateCategories(
  filePath: string,
  errors: string[],
): { status: 'ok' | 'missing' | 'error'; items: CategoryEntry[] } {
  const loaded = loadYamlIfExists(filePath);
  if (!loaded.exists) return { status: 'missing', items: [] };
  if (loaded.error) {
    errors.push(loaded.error);
    return { status: 'error', items: [] };
  }
  const parsed = CategoriesSchema.safeParse(loaded.data);
  if (!parsed.success) {
    errors.push(`categories.yaml: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
    return { status: 'error', items: [] };
  }
  return { status: 'ok', items: parsed.data };
}

export function validateDenylist(
  filePath: string,
  errors: string[],
): { status: 'ok' | 'missing' | 'error'; data: Denylist } {
  const loaded = loadYamlIfExists(filePath);
  if (!loaded.exists) return { status: 'missing', data: FALLBACK_DENYLIST };
  if (loaded.error) {
    errors.push(loaded.error);
    return { status: 'error', data: FALLBACK_DENYLIST };
  }
  const parsed = DenylistSchema.safeParse(loaded.data);
  if (!parsed.success) {
    errors.push(`denylist.yaml: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
    return { status: 'error', data: FALLBACK_DENYLIST };
  }
  return { status: 'ok', data: parsed.data };
}

export function validateApps(
  filePath: string,
  validCategoryIds: ReadonlySet<string>,
  errors: string[],
): { status: 'ok' | 'missing' | 'error'; items: AppRegistryEntry[] } {
  const loaded = loadYamlIfExists(filePath);
  if (!loaded.exists) return { status: 'missing', items: [] };
  if (loaded.error) {
    errors.push(loaded.error);
    return { status: 'error', items: [] };
  }
  const parsed = AppRegistryListSchema.safeParse(loaded.data);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    errors.push(`apps.yaml: ${details}`);
    return { status: 'error', items: [] };
  }
  if (validCategoryIds.size > 0) {
    for (const app of parsed.data) {
      for (const cat of app.categories) {
        if (!validCategoryIds.has(cat)) {
          errors.push(`apps.yaml: app "${app.id}" references unknown category "${cat}"`);
        }
      }
    }
  }
  return { status: errors.length === 0 ? 'ok' : 'error', items: parsed.data };
}

export interface CollectionsValidationResult {
  status: 'ok' | 'missing' | 'error';
  count: number;
  warnings: string[];
}

export function validateOptionalCollections(
  filePath: string,
  validAppIds: ReadonlySet<string>,
  errors: string[],
): CollectionsValidationResult {
  const loaded = loadYamlIfExists(filePath);
  if (!loaded.exists) return { status: 'missing', count: 0, warnings: [] };
  if (loaded.error) {
    errors.push(loaded.error);
    return { status: 'error', count: 0, warnings: [] };
  }
  if (loaded.data === null || loaded.data === undefined) {
    return { status: 'ok', count: 0, warnings: [] };
  }
  const parsed = CollectionsSchema.safeParse(loaded.data);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    errors.push(`collections.yaml: ${details}`);
    return { status: 'error', count: 0, warnings: [] };
  }
  const warnings: string[] = [];
  if (validAppIds.size > 0) {
    for (const col of parsed.data) {
      const missing = col.apps.filter((id) => !validAppIds.has(id));
      if (missing.length > 0) {
        warnings.push(
          `collections.yaml: "${col.id}" references missing app id(s): ${missing.join(', ')} (skipped safely)`,
        );
      }
    }
  }
  return { status: 'ok', count: parsed.data.length, warnings };
}
