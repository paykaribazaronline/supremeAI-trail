const DEFAULT_REACT_HOOKS = [
  'useState',
  'useEffect',
  'useRef',
  'useMemo',
  'useCallback',
  'useReducer',
  'useContext',
  'createContext',
  'Fragment',
];

export interface TransformedPreviewCode {
  transformedCode: string;
  usesEsmImports: boolean;
  importMapJson: string;
  reactBindings: string[];
}

export function transformCodeForBrowserPreview(rawSource: string): TransformedPreviewCode {
  let code = String(rawSource || '');
  const externalPackages = new Set<string>();

  // Strip React imports and collect any external bare package specifiers
  code = code.replace(
    /^\s*import\s+([^;\n]+?)\s+from\s+['"]([^'"]+)['"]\s*;?\s*$/gm,
    (_full, clause: string, spec: string) => {
      if (spec === 'react' || spec === 'react-dom' || spec === 'react-dom/client') {
        return '';
      }
      if (spec.endsWith('.css') || spec.startsWith('.')) {
        return '';
      }
      externalPackages.add(spec);
      const cleanClause = clause.trim();
      if (cleanClause.startsWith('{')) {
        return `const ${cleanClause} = await import(${JSON.stringify(spec)});`;
      }
      if (cleanClause.startsWith('* as ')) {
        const alias = cleanClause.slice(5).trim();
        return `const ${alias} = await import(${JSON.stringify(spec)});`;
      }
      return `const __mod_${externalPackages.size} = await import(${JSON.stringify(spec)}); const ${cleanClause} = __mod_${externalPackages.size}.default || __mod_${externalPackages.size};`;
    }
  );

  // Strip side-effect CSS imports
  code = code.replace(/^\s*import\s+['"][^'"]+\.css['"]\s*;?\s*$/gm, '');

  // Rewrite default exports to __DefaultExport__
  code = code.replace(
    /export\s+default\s+function\s+([A-Za-z_$][\w$]*)/,
    'function $1'
  );
  if (/export\s+default\s+function\s*\(/.test(code)) {
    code = code.replace(/export\s+default\s+function\s*\(/, 'const __DefaultExport__ = function(');
  } else if (/export\s+default\s+/.test(code)) {
    code = code.replace(/export\s+default\s+/, 'const __DefaultExport__ = ');
  } else {
    const fnMatch = rawSource.match(/export\s+default\s+function\s+([A-Za-z_$][\w$]*)/);
    if (fnMatch?.[1]) {
      code += `\nconst __DefaultExport__ = ${fnMatch[1]};`;
    }
  }

  // Strip named `export ` modifiers
  code = code.replace(/^\s*export\s+(?=(?:const|let|var|function|class|interface|type|enum)\b)/gm, '');

  const imports: Record<string, string> = {};
  for (const pkg of externalPackages) {
    imports[pkg] = `https://esm.sh/${pkg}`;
  }

  return {
    transformedCode: code,
    usesEsmImports: externalPackages.size > 0,
    importMapJson: JSON.stringify({ imports }, null, 2),
    reactBindings: DEFAULT_REACT_HOOKS,
  };
}
