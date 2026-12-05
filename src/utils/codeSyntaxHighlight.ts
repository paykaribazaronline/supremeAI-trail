function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const KEYWORDS = new Set([
  'async',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'def',
  'default',
  'delete',
  'do',
  'elif',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'fn',
  'for',
  'from',
  'function',
  'if',
  'impl',
  'import',
  'in',
  'interface',
  'let',
  'match',
  'new',
  'null',
  'private',
  'pub',
  'public',
  'return',
  'static',
  'struct',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'type',
  'typeof',
  'undefined',
  'var',
  'void',
  'while',
  'yield',
]);

/**
 * বাংলা মন্তব্য: হালকা সিনট্যাক্স হাইলাইটার — DOMPurify-নিরাপদ span ট্যাগ রিটার্ন করে।
 */
export function highlightCodeBlockHtml(code: string, _lang = ''): string {
  const escaped = escapeHtml(String(code || ''));
  const tokenRe =
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  return escaped.replace(tokenRe, (token) => {
    if (token.startsWith('//') || token.startsWith('/*') || token.startsWith('#')) {
      return `<span class="text-slate-400 italic">${token}</span>`;
    }
    if (token.startsWith('&quot;') || token.startsWith("'") || token.startsWith('`')) {
      return `<span class="text-emerald-400">${token}</span>`;
    }
    if (/^\d/.test(token)) {
      return `<span class="text-amber-400">${token}</span>`;
    }
    if (KEYWORDS.has(token)) {
      return `<span class="text-sky-400 font-medium">${token}</span>`;
    }
    return token;
  });
}
