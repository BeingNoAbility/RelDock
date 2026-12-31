/**
 * Local ESLint security plugin banning unsafe DOM HTML sinks and dynamic code
 * execution in source files (v2.9 Pillar 4 anti-regression gate).
 */

const UNSAFE_HTML_PROPS = new Set(['innerHTML', 'outerHTML']);
const DOCUMENT_WRITE_METHODS = new Set(['write', 'writeln']);
const GLOBAL_OBJECTS = new Set(['window', 'globalThis', 'self']);

function getStaticMemberName(node) {
  if (!node.computed) {
    return node.property.type === 'Identifier' ? node.property.name : null;
  }
  if (node.property.type === 'Literal' && typeof node.property.value === 'string') {
    return node.property.value;
  }
  if (node.property.type === 'TemplateLiteral' && node.property.expressions.length === 0) {
    return node.property.quasis[0]?.value.cooked ?? null;
  }
  return null;
}

function isDocumentObject(obj) {
  if (obj.type === 'Identifier') {
    return obj.name === 'document';
  }
  if (obj.type === 'MemberExpression') {
    return getStaticMemberName(obj) === 'document';
  }
  return false;
}

function isGlobalScopeObject(obj) {
  return obj.type === 'Identifier' && GLOBAL_OBJECTS.has(obj.name);
}

function unwrapCallee(node) {
  return node.type === 'ChainExpression' ? node.expression : node;
}

function checkMemberCall(context, node, callee) {
  const prop = getStaticMemberName(callee);
  if (!prop) {
    return;
  }
  if (prop === 'insertAdjacentHTML') {
    context.report({ node, messageId: 'noInsertAdjacentHtml' });
    return;
  }
  if (DOCUMENT_WRITE_METHODS.has(prop) && isDocumentObject(callee.object)) {
    context.report({ node, messageId: 'noDocumentWrite', data: { method: prop } });
    return;
  }
  if (prop === 'eval' && isGlobalScopeObject(callee.object)) {
    context.report({ node, messageId: 'noEval' });
  } else if (prop === 'Function' && isGlobalScopeObject(callee.object)) {
    context.report({ node, messageId: 'noNewFunction' });
  }
}

function checkCallExpression(context, node) {
  const callee = unwrapCallee(node.callee);
  if (callee.type === 'Identifier') {
    if (callee.name === 'eval') {
      context.report({ node, messageId: 'noEval' });
    } else if (callee.name === 'Function') {
      context.report({ node, messageId: 'noNewFunction' });
    }
    return;
  }
  if (callee.type === 'MemberExpression') {
    checkMemberCall(context, node, callee);
  }
}

function checkNewExpression(context, node) {
  const callee = unwrapCallee(node.callee);
  if (callee.type === 'Identifier' && callee.name === 'Function') {
    context.report({ node, messageId: 'noNewFunction' });
    return;
  }
  if (
    callee.type === 'MemberExpression' &&
    getStaticMemberName(callee) === 'Function' &&
    isGlobalScopeObject(callee.object)
  ) {
    context.report({ node, messageId: 'noNewFunction' });
  }
}

const noUnsafeDomHtmlRule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow unsafe DOM HTML injection sinks, eval, and dynamic Function',
    },
    schema: [],
    messages: {
      noDangerouslySetInnerHtml:
        'Avoid dangerouslySetInnerHTML; render structured JSX nodes or textContent instead.',
      noUnsafeHtmlProp:
        'Avoid assigning to .{{prop}}; use textContent or DOM APIs instead.',
      noInsertAdjacentHtml:
        'Avoid insertAdjacentHTML(); use textContent or DOM APIs instead.',
      noDocumentWrite: 'Avoid document.{{method}}(); it violates strict CSP and XSS hardening.',
      noEval: 'Avoid eval(); dynamic code execution violates strict CSP.',
      noNewFunction: 'Avoid Function constructor; dynamic code execution violates strict CSP.',
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type === 'JSXIdentifier' && node.name.name === 'dangerouslySetInnerHTML') {
          context.report({ node, messageId: 'noDangerouslySetInnerHtml' });
        }
      },
      AssignmentExpression(node) {
        if (node.left.type !== 'MemberExpression') {
          return;
        }
        const prop = getStaticMemberName(node.left);
        if (prop && UNSAFE_HTML_PROPS.has(prop)) {
          context.report({ node, messageId: 'noUnsafeHtmlProp', data: { prop } });
        }
      },
      CallExpression(node) {
        checkCallExpression(context, node);
      },
      NewExpression(node) {
        checkNewExpression(context, node);
      },
    };
  },
};

export const securityPlugin = {
  rules: {
    'no-unsafe-dom-html': noUnsafeDomHtmlRule,
  },
};
