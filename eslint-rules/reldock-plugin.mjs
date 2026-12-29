/**
 * Local ESLint plugin enforcing hard effective-line limits alongside ESLint's
 * built-in `max-lines` soft warning limit (DESIGN.md Chapter 9).
 */

function isFullCommentLine(lineNumber, lines, commentsByLine) {
  const commentColumns = commentsByLine.get(lineNumber);
  if (!commentColumns || commentColumns.length === 0) {
    return false;
  }
  const rawLine = lines[lineNumber - 1] ?? '';
  let stripped = rawLine;
  for (const range of commentColumns) {
    stripped =
      stripped.slice(0, range.start) +
      ' '.repeat(Math.max(0, range.end - range.start)) +
      stripped.slice(range.end);
  }
  return stripped.trim().length === 0;
}

function buildCommentLineMap(sourceCode) {
  const map = new Map();
  const lines = sourceCode.lines;
  for (const comment of sourceCode.getAllComments()) {
    const startLine = comment.loc.start.line;
    const endLine = comment.loc.end.line;
    for (let line = startLine; line <= endLine; line += 1) {
      const text = lines[line - 1] ?? '';
      const start = line === startLine ? comment.loc.start.column : 0;
      const end = line === endLine ? comment.loc.end.column : text.length;
      const existing = map.get(line) ?? [];
      existing.push({ start, end });
      map.set(line, existing);
    }
  }
  return map;
}

export function countEffectiveLines(sourceCode, options = {}) {
  const skipBlankLines = options.skipBlankLines ?? true;
  const skipComments = options.skipComments ?? true;
  const lines = sourceCode.lines;
  const commentsByLine = skipComments ? buildCommentLineMap(sourceCode) : new Map();

  let count = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const text = lines[i] ?? '';
    if (skipBlankLines && text.trim().length === 0) {
      continue;
    }
    if (skipComments && isFullCommentLine(i + 1, lines, commentsByLine)) {
      continue;
    }
    count += 1;
  }
  return count;
}

const maxLinesHardRule = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Enforce hard effective-line cap (anti-monolith CI blocker)',
    },
    schema: [
      {
        type: 'object',
        properties: {
          max: { type: 'integer', minimum: 1 },
          skipBlankLines: { type: 'boolean' },
          skipComments: { type: 'boolean' },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      exceed:
        'File has {{actual}} effective lines, exceeding hard limit of {{max}} (DESIGN.md §9.1).',
    },
  },
  create(context) {
    const opts = context.options[0] ?? {};
    const max = opts.max ?? 350;
    return {
      'Program:exit'(node) {
        const effective = countEffectiveLines(context.sourceCode, opts);
        if (effective > max) {
          context.report({
            node,
            messageId: 'exceed',
            data: { actual: String(effective), max: String(max) },
          });
        }
      },
    };
  },
};

export const reldockPlugin = {
  rules: {
    'max-lines-hard': maxLinesHardRule,
  },
};
