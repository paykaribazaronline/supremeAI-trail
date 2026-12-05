import type { VirtualProjectFile, ProjectRuntime } from './artifactStreamParser';

export interface ServerProjectRunResult {
  ok?: boolean;
  runtime?: string;
  entryFile?: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs?: number;
  htmlOutput?: string;
  error?: string;
}

export interface ProjectRenderPlan {
  mode: 'html' | 'bundled-jsx' | 'server-output' | 'source';
  srcDoc?: string;
  bundledCode?: string;
  bundledLang?: string;
  extraCss?: string;
  label?: string;
  routes: string[];
}

export function bundleMultiFileWebProject(
  files: VirtualProjectFile[],
  entryPath?: string
): { html?: string; code?: string; lang?: string; extraCss: string } {
  const cssFiles = files.filter((f) => f.path.toLowerCase().endsWith('.css'));
  const extraCss = cssFiles.map((f) => f.content).join('\n\n');

  const htmlFile =
    files.find((f) => f.path === entryPath && /\.html?$/i.test(f.path)) ||
    files.find((f) => /(?:^|\/)index\.html?$/i.test(f.path)) ||
    files.find((f) => /\.html?$/i.test(f.path));

  if (htmlFile) {
    let html = htmlFile.content;
    if (extraCss) {
      const safeCss = extraCss.replace(/<\/style>/gi, '<\\/style>');
      html = /<\/head>/i.test(html)
        ? html.replace(/<\/head>/i, `<style>${safeCss}</style>\n</head>`)
        : `<style>${safeCss}</style>\n${html}`;
    }
    const jsFiles = files.filter((f) => /\.(?:m?js)$/i.test(f.path) && f.path !== htmlFile.path);
    if (jsFiles.length > 0) {
      const combinedJs = jsFiles
        .map((f) => f.content.replace(/<\/script>/gi, '<\\/script>'))
        .join('\n;\n');
      html = /<\/body>/i.test(html)
        ? html.replace(/<\/body>/i, `<script>${combinedJs}</script>\n</body>`)
        : `${html}\n<script>${combinedJs}</script>`;
    }
    return { html, extraCss };
  }

  const entry =
    files.find((f) => f.path === entryPath) ||
    files.find((f) => /(?:App|main|index)\.(?:tsx|jsx|ts|js)$/i.test(f.path)) ||
    files[0];

  if (!entry) return { extraCss };

  const helperModules = files
    .filter((f) => f.path !== entry.path && /\.(?:tsx|jsx|ts|js)$/i.test(f.path))
    .map((f) =>
      f.content
        .replace(/^\s*import\s+[^;\n]+from\s+['"]\.[^'"]+['"]\s*;?\s*$/gm, '')
        .replace(/^\s*export\s+default\s+/gm, '')
        .replace(/^\s*export\s+/gm, '')
    )
    .join('\n\n');

  const cleanEntry = entry.content.replace(
    /^\s*import\s+[^;\n]+from\s+['"]\.[^'"]+['"]\s*;?\s*$/gm,
    ''
  );

  return {
    code: helperModules ? `${helperModules}\n\n${cleanEntry}` : cleanEntry,
    lang: entry.lang || (entry.path.endsWith('.tsx') ? 'tsx' : 'jsx'),
    extraCss,
  };
}

export function resolveProjectRenderPlan(params: {
  files: VirtualProjectFile[];
  entryPath?: string;
  runtime?: ProjectRuntime | string;
  activeRoute?: string;
  phpMethod?: string;
  phpFormData?: string | Record<string, string>;
  serverRunResult?: ServerProjectRunResult | null;
  isRunning?: boolean;
  darkMode?: boolean;
}): ProjectRenderPlan {
  const { files, entryPath, runtime, serverRunResult, darkMode = true } = params;
  const phpRoutes = files
    .filter((f) => /\.php$/i.test(f.path))
    .map((f) => '/' + f.path.replace(/^\/+/, '').replace(/^index\.php$/i, ''));
  const routes = phpRoutes.length > 0 ? Array.from(new Set(['/', ...phpRoutes])) : ['/'];

  if (!files || files.length === 0) {
    return { mode: 'source', routes };
  }

  if (serverRunResult?.htmlOutput) {
    return { mode: 'html', srcDoc: serverRunResult.htmlOutput, routes };
  }

  if (runtime === 'php' || runtime === 'node' || runtime === 'shell') {
    if (serverRunResult) {
      const bg = darkMode ? '#0b1120' : '#f8fafc';
      const fg = darkMode ? '#e2e8f0' : '#0f172a';
      const esc = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return {
        mode: 'server-output',
        srcDoc: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;font-family:monospace;background:${bg};color:${fg};white-space:pre-wrap;}</style></head><body>${esc(serverRunResult.stdout || '')}${serverRunResult.stderr ? `<div style="color:#f43f5e;margin-top:8px">${esc(serverRunResult.stderr)}</div>` : ''}</body></html>`,
        routes,
      };
    }
  }

  const bundled = bundleMultiFileWebProject(files, entryPath);
  if (bundled.html) {
    return { mode: 'html', srcDoc: bundled.html, extraCss: bundled.extraCss, routes };
  }
  if (bundled.code) {
    return {
      mode: 'bundled-jsx',
      bundledCode: bundled.code,
      bundledLang: bundled.lang || 'tsx',
      extraCss: bundled.extraCss,
      routes,
    };
  }
  return { mode: 'source', routes };
}
