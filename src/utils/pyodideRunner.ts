export function isPythonRuntimeLang(lang?: string, sourceCode?: string): boolean {
  const clean = String(lang || '').trim().toLowerCase();
  if (clean === 'py' || clean === 'python' || clean === 'python3' || clean === 'py3') {
    return true;
  }
  const code = String(sourceCode || '');
  return !clean && /^\s*(?:def\s+\w+\(|import\s+\w+|from\s+\w+\s+import|print\()/m.test(code);
}

export function buildPyodideSandboxHtml(params: {
  code: string;
  runId: string;
  darkMode?: boolean;
  mode?: 'preview' | 'sandbox';
}): string {
  const { code, runId, darkMode = true } = params;
  const serializedCode = JSON.stringify(String(code || ''));
  const serializedRunId = JSON.stringify(String(runId || 'py_run'));
  const bg = darkMode ? '#0f172a' : '#f8fafc';
  const fg = darkMode ? '#e2e8f0' : '#0f172a';

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { margin: 0; padding: 16px; background: ${bg}; color: ${fg}; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
    pre { white-space: pre-wrap; word-break: break-word; margin: 0; }
    .err { color: #f87171; }
  </style>
  <script src="https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js"></script>
</head>
<body>
  <pre id="out">Loading Python (Pyodide) runtime…</pre>
  <script>
    (async function () {
      const outEl = document.getElementById('out');
      const runId = ${serializedRunId};
      const code = ${serializedCode};
      const logs = [];
      const started = performance.now();
      try {
        const pyodide = await loadPyodide({
          stdout: (line) => { logs.push(line); outEl.textContent = logs.join('\\n'); },
          stderr: (line) => { logs.push('[stderr] ' + line); outEl.textContent = logs.join('\\n'); },
        });
        outEl.textContent = '';
        await pyodide.runPythonAsync(code);
        if (logs.length === 0) outEl.textContent = '(Python execution completed with no stdout)';
        window.parent.postMessage({ type: 'supremeai-sandbox-done', runId, ok: true, durationMs: Math.round(performance.now() - started), logs }, '*');
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        outEl.className = 'err';
        outEl.textContent = msg;
        window.parent.postMessage({ type: 'supremeai-sandbox-error', runId, error: msg }, '*');
      }
    })();
  </script>
</body>
</html>`;
}
