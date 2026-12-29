import type { ComponentChildren } from 'preact';
import { parseSafeMarkdown, type BlockNode, type InlineNode } from '../lib/safe-markdown';

function renderInlines(nodes: readonly InlineNode[]): ComponentChildren {
  return nodes.map((node, index) => {
    if (node.type === 'strong') {
      return (
        <strong key={index} class="font-semibold text-[var(--color-ink)]">
          {node.text}
        </strong>
      );
    }
    if (node.type === 'em') {
      return (
        <em key={index} class="italic">
          {node.value}
        </em>
      );
    }
    if (node.type === 'code') {
      return (
        <code
          key={index}
          class="rd-mono rounded bg-[var(--color-canvas)] px-1 py-0.5 text-[11px] text-[var(--color-ink)]"
        >
          {node.text}
        </code>
      );
    }
    if (node.type === 'link') {
      return (
        <a
          key={index}
          href={node.href}
          target="_blank"
          rel="noopener noreferrer"
          class="font-medium text-[var(--color-brand)] underline-offset-2 hover:underline"
        >
          {node.label}
        </a>
      );
    }
    return node.text;
  });
}

function renderBlock(block: BlockNode, index: number): ComponentChildren {
  if (block.type === 'heading') {
    return (
      <h4 key={index} class="m-0 pt-1 text-xs font-semibold text-[var(--color-ink)] first:pt-0">
        {renderInlines(block.inlines)}
      </h4>
    );
  }
  if (block.type === 'list') {
    return (
      <ul key={index} class="m-0 list-disc space-y-1 pl-4">
        {block.items.map((item, itemIdx) => (
          <li key={itemIdx}>{renderInlines(item)}</li>
        ))}
      </ul>
    );
  }
  if (block.type === 'quote') {
    return (
      <blockquote
        key={index}
        class="m-0 rounded-r-[8px] border-l-2 border-[var(--color-border)] bg-[var(--color-canvas)] px-3 py-2 text-xs text-[var(--color-muted)]"
      >
        {renderInlines(block.inlines)}
      </blockquote>
    );
  }
  return (
    <p key={index} class="m-0">
      {renderInlines(block.inlines)}
    </p>
  );
}

export function SafeMarkdown({
  text,
  blocks,
}: {
  text?: string | null;
  blocks?: readonly BlockNode[];
}) {
  const resolved = blocks ?? parseSafeMarkdown(text);
  if (resolved.length === 0) return null;
  return (
    <div class="space-y-2 break-words text-xs leading-relaxed text-[var(--color-muted)]">
      {resolved.map((block, index) => renderBlock(block, index))}
    </div>
  );
}
