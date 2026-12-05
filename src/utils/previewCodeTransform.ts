const DEFAULT_REACT_BINDINGS = [
  'useState',
  'useEffect',
  'useMemo',
  'useCallback',
  'useRef',
  'useReducer',
  'useContext',
  'createContext',
  'Fragment',
];

export interface BrowserPreviewTransformResult {
  transformedCode: string;
  usesEsmImports: boolean;
  importMapJson: string;
  reactBindings: string[];
}

/**
 * বাংলা মন্তব্য: React/TSX স্নিপেটকে লাইভ ব্রাউজার প্রিভিউর উপযোগী কোডে রূপান্তর করে।
 */
export function transformCodeForBrowserPreview(source: string): BrowserPreviewTransformResult {
  const reactBindingSet = new Set<string>(DEFAULT_REACT_BINDINGS);
  const imports: Record<string, string> = {};
  let usesEsmImports = false;

  const lines = String(source || '').split('\n');
  const keptLines: string[] = [];

  for (const line of lines) {
    const reactImport = line.match(/^\s*import\s+(?:React\s*,?\s*)?(?:\{([^}]+)\})?\s*from\s+['"]react['"]\s*;?\s*$/);
    if (reactImport) {
      if (reactImport[1]) {
        for (const spec of reactImport[1].split(',')) {
          const clean = spec.replace(/\btype\s+/g, '').trim().split(/\s+as\s+/)[0];
          if (clean) reactBindingSet.add(clean);
        }
      }
      continue;
    }
    if (/^\s*import\s+.*from\s+['"]react-dom(?:\/client)?['"]\s*;?\s*$/.test(line)) {
      continue;
    }
    if (/^\s*import\s+['"][^'"]+\.css['"]\s*;?\s*$/.test(line)) {
      continue;
    }
    const otherImport = line.match(/^\s*import\s+[\s\S]*?from\s+['"]([^'"]+)['"]\s*;?\s*$/);
    if (otherImport) {
      const pkg = otherImport[1];
      if (!pkg.startsWith('.') && !pkg.startsWith('/')) {
        usesEsmImports = true;
        imports[pkg] = `https://esm.sh/${pkg}`;
      }
      continue;
    }
    keptLines.push(line);
  }

  let transformedCode = keptLines.join('\n');
  transformedCode = transformedCode
    .replace(/export\s+default\s+function\s+([A-Za-z_]\w*)/g, 'function $1')
    .replace(/export\s+default\s+function\s*\(/g, 'const __DefaultExport__ = function(')
    .replace(/export\s+default\s+([A-Za-z_]\w*)\s*;?/g, 'const __DefaultExport__ = $1;')
    .replace(/export\s+default\s+/g, 'const __DefaultExport__ = ')
    .replace(/\bexport\s+(?=(?:const|let|var|function|class|interface|type)\b)/g, '');

  const importMapJson = JSON.stringify({ imports }, null, 2);
  return {
    transformedCode,
    usesEsmImports,
    importMapJson,
    reactBindings: Array.from(reactBindingSet),
  };
}
