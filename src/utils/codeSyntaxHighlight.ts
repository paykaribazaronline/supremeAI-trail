function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const KEYWORDS_RE =
  /\b(async|await|break|case|catch|class|const|continue|default|def|delete|do|elif|else|enum|export|extends|false|finally|fn|for|from|func|function|if|impl|import|in|interface|let|match|mut|new|null|None|package|private|protected|pub|public|readonly|return|self|static|struct|super|switch|this|throw|true|True|False|try|type|typeof|undefined|use|var|void|while|yield)\b/g;

/**
 * Lightweight deterministic HTML syntax highlighter for chat code blocks.
 * Escapes all raw HTML first to prevent XSS before applying span classes.
 */
export function highlightCodeBlockHtml(code: string, _lang = ''): string {
  const raw = String(code || '');
  if (!raw) return '';

  const tokens: string[] = [];
  const stash = (html: string) => {
    const id = `@@SUPREME_TOK_${tokens.length}@@`;
    tokens.push(html);
    return id;
  };

  let text = escapeHtml(raw);

  // Comments
  text = text.replace(/(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)/g, (m) =>
    stash(`<span class="text-slate-400 italic">${m}</span>`)
  );

  // Strings
  text = text.replace(/(&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/g, (m) =>
    stash(`<span class="text-emerald-400">${m}</span>`)
  );

  // Numbers
  text = text.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="text-amber-300">$1</span>');

  // Keywords
  text = text.replace(KEYWORDS_RE, '<span class="text-sky-400 font-medium">$1</span>');

  return text.replace(/@@SUPREME_TOK_(\d+)@@/g, (_m, idx) => tokens[Number(idx)] ?? '');
}
