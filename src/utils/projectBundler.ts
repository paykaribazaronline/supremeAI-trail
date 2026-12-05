import type { ProjectRuntime, VirtualProjectFile } from './artifactStreamParser';
import { executeVirtualPhpProject } from './phpPreviewRuntime';
import { buildPyodideSandboxHtml } from './pyodideRunner';

export interface ServerProjectRunResult {
  ok?: boolean;
  runtime: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  entryFile?: string;
  error?: string;
  durationMs?: number;
  previewHtml?: string;
}

export interface ProjectRenderPlan {
  mode: 'html' | 'react' | 'php' | 'python' | 'server-console';
  srcDoc?: string;
  bundledCode?: string;
  bundledLang?: string;
  extraCss?: string;
  entryPath: string;
  routes?: string[];
}

export function bundleMultiFileWebProject(
  files: ReadonlyArray<VirtualProjectFile>,
  entryPath?: string
): { html: string; css: string; js: string; entryPath: string } {
  const htmlFile =
    files.find((f) => f.path === entryPath && /\.html?$/i.test(f.path)) ||
    files.find((f) => /index\.html?$/i.test(f.path)) ||
    files.find((f) => /\.html?$/i.test(f.path));
  const css = files
    .filter((f) => /\.css$/i.test(f.path))
    .map((f) => f.content)
    .join('\n\n');
  const js = files
    .filter((f) => /\.(m?js|ts)$/i.test(f.path) && !/\.d\.ts$/i.test(f.path))
    .map((f) => f.content)
    .join('\n\n');

  let html = htmlFile?.content || '<!doctype html><html><head><meta charset="utf-8" /></head><body><div id="app"></div></body></html>';
  const safeCss = css.replace(/<\/style>/gi, '<\\/style>');
  const safeJs = js.replace(/<\/script>/gi, '<\\/script>');

  if (safeCss.trim()) {
    html = /<\/head>/i.test(html)
      ? html.replace(/<\/head>/i, `<style>\n${safeCss}\n</style>\n</head>`)
      : `<style>\n${safeCss}\n</style>\n${html}`;
  }
  if (safeJs.trim()) {
    html = /<\/body>/i.test(html)
      ? html.replace(/<\/body>/i, `<script>\n${safeJs}\n</script>\n</body>`)
      : `${html}\n<script>\n${safeJs}\n</script>`;
  }

  return { html, css, js, entryPath: htmlFile?.path || entryPath || 'index.html' };
}

export function resolveProjectRenderPlan(params: {
  files: ReadonlyArray<VirtualProjectFile>;
  entryPath?: string;
  runtime?: ProjectRuntime | string;
  activeRoute?: string;
  phpMethod?: string;
  phpFormData?: Record<string, string>;
  serverRunResult?: ServerProjectRunResult | null;
  isRunning?: boolean;
  darkMode?: boolean;
}): ProjectRenderPlan {
  const { files, entryPath, runtime, darkMode = true } = params;
  const effectiveEntry = entryPath || files[0]?.path || 'index.html';

  if (runtime === 'php' || files.some((f) => /\.php$/i.test(f.path))) {
    const php = executeVirtualPhpProject({
      files,
      entryPath: effectiveEntry,
      route: params.activeRoute || '/',
      method: params.phpMethod || 'GET',
      formData: params.phpFormData,
    });
    return { mode: 'php', srcDoc: php.html, entryPath: effectiveEntry, routes: php.routes };
  }

  if (runtime === 'python' || /\.py$/i.test(effectiveEntry)) {
    const pyFile = files.find((f) => f.path === effectiveEntry) || files.find((f) => /\.py$/i.test(f.path));
    return {
      mode: 'python',
      srcDoc: buildPyodideSandboxHtml({
        code: pyFile?.content || '',
        runId: 'py_project',
        darkMode,
        mode: 'preview',
      }),
      entryPath: pyFile?.path || effectiveEntry,
    };
  }

  const reactEntry =
    files.find((f) => f.path === effectiveEntry && /\.(tsx|jsx)$/i.test(f.path)) ||
    files.find((f) => /App\.(tsx|jsx)$/i.test(f.path)) ||
    files.find((f) => /\.(tsx|jsx)$/i.test(f.path));

  if (reactEntry) {
    const extraCss = files
      .filter((f) => /\.css$/i.test(f.path))
      .map((f) => f.content)
      .join('\n\n');
    return {
      mode: 'react',
      bundledCode: reactEntry.content,
      bundledLang: reactEntry.path.endsWith('.jsx') ? 'jsx' : 'tsx',
      extraCss,
      entryPath: reactEntry.path,
    };
  }

  const bundled = bundleMultiFileWebProject(files, effectiveEntry);
  return {
    mode: 'html',
    srcDoc: bundled.html,
    entryPath: bundled.entryPath,
  };
}
