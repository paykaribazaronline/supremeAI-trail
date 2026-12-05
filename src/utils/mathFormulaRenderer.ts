const LATEX_SYMBOLS: Array<[RegExp, string]> = [
  [/\\alpha\b/g, 'α'],
  [/\\beta\b/g, 'β'],
  [/\\gamma\b/g, 'γ'],
  [/\\delta\b/g, 'δ'],
  [/\\theta\b/g, 'θ'],
  [/\\lambda\b/g, 'λ'],
  [/\\mu\b/g, 'μ'],
  [/\\pi\b/g, 'π'],
  [/\\sigma\b/g, 'σ'],
  [/\\omega\b/g, 'ω'],
  [/\\Omega\b/g, 'Ω'],
  [/\\Delta\b/g, 'Δ'],
  [/\\Sigma\b/g, 'Σ'],
  [/\\times\b/g, '×'],
  [/\\div\b/g, '÷'],
  [/\\pm\b/g, '±'],
  [/\\leq\b/g, '≤'],
  [/\\geq\b/g, '≥'],
  [/\\neq\b/g, '≠'],
  [/\\approx\b/g, '≈'],
  [/\\infty\b/g, '∞'],
  [/\\rightarrow\b/g, '→'],
  [/\\leftarrow\b/g, '←'],
  [/\\cdot\b/g, '·'],
  [/\\sqrt\{([^}]+)\}/g, '√($1)'],
  [/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)'],
];

function prettifyLatex(expr: string): string {
  let out = expr.trim();
  for (const [re, sym] of LATEX_SYMBOLS) {
    out = out.replace(re, sym);
  }
  return out;
}

/**
 * Renders $$...$$ display math and $...$ inline math into clean styled markup
 * without touching fenced or inline code blocks.
 */
export function renderMathFormulasInMarkdown(markdown: string): string {
  const input = String(markdown || '');
  if (!input || !input.includes('$')) return input;

  const parts = input.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts
    .map((segment, idx) => {
      if (idx % 2 === 1) return segment;
      let next = segment.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => {
        const clean = prettifyLatex(expr).replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return `\n<div class="math-block font-mono text-sm px-3 py-2 my-2 rounded-lg bg-slate-100/70 dark:bg-slate-800/70 overflow-x-auto">${clean}</div>\n`;
      });
      next = next.replace(/(?<!\$)\$(?!\$)([^$\n]+?)(?<!\$)\$(?!\$)/g, (_m, expr: string) => {
        if (/^\d/.test(expr.trim()) && !/[=+\-*/\\^_]/.test(expr)) return `$${expr}$`;
        const clean = prettifyLatex(expr).replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return `<code class="math-inline font-mono">${clean}</code>`;
      });
      return next;
    })
    .join('');
}
