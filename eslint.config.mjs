import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import importX from 'eslint-plugin-import-x';
import astroPlugin from 'eslint-plugin-astro';
import { LAYER_ZONES } from './eslint-rules/layer-zones.mjs';
import { reldockPlugin } from './eslint-rules/reldock-plugin.mjs';
import { securityPlugin } from './eslint-rules/security-plugin.mjs';

const LINE_COUNT_BASE = { skipBlankLines: true, skipComments: true };

const IMPORT_RESOLVER_SETTINGS = {
  'import-x/resolver': {
    typescript: {
      alwaysTryTypes: true,
      project: ['./tsconfig.json', './packages/*/tsconfig.json', './apps/*/tsconfig.json'],
    },
    node: true,
  },
};

function restrictPackages(patterns, message) {
  return {
    'no-restricted-imports': [
      'error',
      { patterns: patterns.map((group) => ({ group: [group, `${group}/*`], message })) },
    ],
  };
}

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.astro/**',
      '.preview/**',
      'coverage/**',
      '**/*.yaml',
      '**/*.yml',
      '**/*.json',
      '**/*.css',
      '**/*.md',
      '**/*.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...astroPlugin.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    plugins: {
      'import-x': importX,
      reldock: reldockPlugin,
    },
    settings: IMPORT_RESOLVER_SETTINGS,
    rules: {
      'max-lines': ['warn', { max: 200, ...LINE_COUNT_BASE }],
      'reldock/max-lines-hard': ['error', { max: 350, ...LINE_COUNT_BASE }],
      'max-lines-per-function': ['error', { max: 60, IIFEs: true, ...LINE_COUNT_BASE }],
      complexity: ['error', 12],
      'import-x/no-cycle': ['error', { maxDepth: 10, ignoreExternal: true }],
      'import-x/no-restricted-paths': ['error', { zones: LAYER_ZONES }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
    },
  },
  {
    files: ['packages/schema/**/*.{ts,tsx}'],
    rules: restrictPackages(
      ['@reldock/matcher', '@reldock/exporters', '@reldock/pipeline', '@reldock/web'],
      'packages/schema is the bottom contract layer and cannot import upper layers.',
    ),
  },
  {
    files: ['packages/matcher/**/*.{ts,tsx}'],
    rules: restrictPackages(
      ['@reldock/exporters', '@reldock/pipeline', '@reldock/web'],
      'packages/matcher may only depend on @reldock/schema.',
    ),
  },
  {
    files: ['packages/exporters/**/*.{ts,tsx}'],
    rules: restrictPackages(
      ['@reldock/matcher', '@reldock/pipeline', '@reldock/web'],
      'packages/exporters may only depend on @reldock/schema.',
    ),
  },
  {
    files: ['packages/pipeline/**/*.{ts,tsx}'],
    rules: restrictPackages(
      ['@reldock/web'],
      'packages/pipeline cannot depend on apps/web.',
    ),
  },
  {
    files: ['apps/web/**/*.{ts,tsx,astro}'],
    rules: restrictPackages(
      ['@reldock/pipeline', '@reldock/matcher'],
      'apps/web communicates with pipeline strictly via @reldock/schema static JSON contracts.',
    ),
  },
  {
    files: ['apps/web/src/**/*.astro'],
    plugins: {
      'import-x': importX,
      reldock: reldockPlugin,
    },
    settings: IMPORT_RESOLVER_SETTINGS,
    rules: {
      'max-lines': ['warn', { max: 250, ...LINE_COUNT_BASE }],
      'reldock/max-lines-hard': ['error', { max: 400, ...LINE_COUNT_BASE }],
      'max-lines-per-function': 'off',
      complexity: 'off',
      'import-x/no-cycle': ['error', { maxDepth: 10, ignoreExternal: true }],
      'import-x/no-restricted-paths': ['error', { zones: LAYER_ZONES }],
      'astro/no-set-html-directive': 'error',
    },
  },
  {
    files: [
      'packages/*/src/**/*.{ts,tsx}',
      'apps/web/src/**/*.{ts,tsx,astro}',
      'apps/web/src/**/*.astro/*.{js,ts}',
    ],
    ignores: ['**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}', '**/__tests__/**'],
    plugins: {
      'reldock-security': securityPlugin,
    },
    rules: {
      'reldock-security/no-unsafe-dom-html': 'error',
    },
  },
  {
    files: [
      '**/*.test.ts',
      '**/*.spec.ts',
      '**/__tests__/**',
      '**/test/fixtures/**',
      '**/i18n/**',
    ],
    rules: {
      'max-lines': 'off',
      'reldock/max-lines-hard': 'off',
      'max-lines-per-function': 'off',
      complexity: 'off',
    },
  },
];
