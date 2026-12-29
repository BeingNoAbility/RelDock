import type { CollectionEntry } from '@reldock/schema';
import { render } from 'preact';
import type { Locale } from '../i18n';
import type { StackCatalogApp } from '../lib/stack-catalog';
import { StackWorkbench } from './StackWorkbench';

function mountStack(): void {
  const root = document.getElementById('rd-stack-root');
  if (!root) {
    return;
  }
  const raw = root.dataset.payload;
  if (!raw) {
    return;
  }
  try {
    const parsed = JSON.parse(raw) as {
      locale: Locale;
      catalog: StackCatalogApp[];
      collections?: CollectionEntry[];
      catalogUrl: string;
    };
    render(
      <StackWorkbench
        locale={parsed.locale}
        catalog={parsed.catalog}
        collections={parsed.collections ?? []}
        catalogUrl={parsed.catalogUrl}
      />,
      root,
    );
  } catch {
    // Ignore malformed payload.
  }
}

mountStack();
