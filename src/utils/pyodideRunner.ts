export function isPythonRuntimeLang(lang?: string | null, code?: string): boolean {
  const norm = String(lang || '').trim().toLowerCase();
  if (norm === 'python' || norm === 'py' || norm === 'py3' || norm === 'python3') {
    return true;
  }
  if (!norm && code) {
    return /^\s*(?:def\s+\w+\s*\(|import\s+\w+|from\s+\w+\s+import\b|print\s*\()/m.test(code);
  }
  return false;
}

export function buildPyodideSandboxHtml(params: {
  code: string;
  runId: string;
  darkMode?: boolean;
  mode?: 'preview' | 'sandbox';
}): string {
  const { code, runId, darkMode = true, mode = 'sandbox' } = params;
  const bg = darkMode ? '#090d16' : '#f8fafc';
  const fg = darkMode ? '#e2e8f0' : '#0f172a';
  const serializedCode = JSON.stringify(code).replace(/<\/script>/gi, '<\\/script>');
  const serializedRunId = JSON.stringify(runId);

  return `<!DOCTYPE html>
<html class="${darkMode ? 'dark' : ''}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { margin: 0; padding: 16px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: ${bg}; color: ${fg}; font-size: 13px; line-height: 1.5; }
    #out { white-space: pre-wrap; word-break: break-word; }
    .err { color: #f43f5e; }
    .status { color: #38bdf8; font-size: 12px; margin-bottom: 8px; }
  </style>
</head>
<body>
  <div id="status" class="status">Loading Python 3 (Pyodide WebAssembly)...</div>
  <div id="out"></div>
  <script src="https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js"></script>
  <script>
    (async function() {
      const outEl = document.getElementById('out');
      const statusEl = document.getElementById('status');
      const runId = ${serializedRunId};
      const emit = (level, text) => {
        const line = document.createElement('div');
        if (level === 'error') line.className = 'err';
        line.textContent = String(text);
        outEl.appendChild(line);
        try {
          window.parent.postMessage({ channel: 'supremeai-sandbox', runId, type: 'log', level, text: String(text) }, '*');
        } catch (_) {}
      };
      try {
        const pyodide = await loadPyodide({
          stdout: (t) => emit('log', t),
          stderr: (t) => emit('error', t),
        });
        statusEl.textContent = ${JSON.stringify(mode === 'preview' ? 'Python 3.12 Output' : 'Python 3.12 Ready')};
        const result = await pyodide.runPythonAsync(${serializedCode});
        if (result !== undefined && result !== null) {
          emit('result', String(result));
        }
        window.parent.postMessage({ channel: 'supremeai-sandbox', runId, type: 'done' }, '*');
        window.parent.postMessage({ channel: 'supremeai-preview', type: 'verified' }, '*');
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        statusEl.textContent = 'Python execution error';
        emit('error', msg);
        window.parent.postMessage({ channel: 'supremeai-sandbox', runId, type: 'error', message: msg }, '*');
        window.parent.postMessage({ channel: 'supremeai-preview', type: 'error', message: msg }, '*');
      }
    })();
  </script>
</body>
</html>`;
}
