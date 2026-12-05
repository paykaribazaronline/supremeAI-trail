function formatSimpleLatex(expr: string): string {
  return expr
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^}]+)\}/g, '√($1)')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\pm/g, '±')
    .replace(/\\leq|\\le/g, '≤')
    .replace(/\\geq|\\ge/g, '≥')
    .replace(/\\neq|\\ne/g, '≠')
    .replace(/\\approx/g, '≈')
    .replace(/\\infty/g, '∞')
    .replace(/\\pi/g, 'π')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\delta/g, 'δ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\sum/g, '∑')
    .replace(/\\int/g, '∫')
    .replace(/\\rightarrow|\\to/g, '→')
    .replace(/\\cdot/g, '·')
    .trim();
}

/**
 * বাংলা মন্তব্য: মার্কডাউনের LaTeX ফর্মুলা ($$...$$ ও \(...\)) কোড-ব্লক অক্ষত রেখে পাঠযোগ্য রূপে সাজায়।
 */
export function renderMathFormulasInMarkdown(markdown: string): string {
  const raw = String(markdown || '');
  if (!raw) return '';

  const segments = raw.split(/(```[\s\S]*?```|`[^`]*`)/g);
  return segments
    .map((segment, index) => {
      if (index % 2 === 1) return segment;
      let out = segment.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => {
        return `\n<div class="my-2 px-3 py-2 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 font-mono text-sm overflow-x-auto">${formatSimpleLatex(expr)}</div>\n`;
      });
      out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_m, expr: string) => {
        return `\n<div class="my-2 px-3 py-2 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 font-mono text-sm overflow-x-auto">${formatSimpleLatex(expr)}</div>\n`;
      });
      out = out.replace(/\\\(([^)]+?)\\\)/g, (_m, expr: string) => {
        return `<code class="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-xs">${formatSimpleLatex(expr)}</code>`;
      });
      return out;
    })
    .join('');
}
