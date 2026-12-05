export interface LineDiffEntry {
  kind: 'equal' | 'add' | 'remove';
  type: 'equal' | 'add' | 'remove';
  content: string;
  line: string;
  oldLine?: number;
  newLine?: number;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export interface DiffSummary {
  added: number;
  removed: number;
  additions: number;
  deletions: number;
  unchanged: number;
  hasChanges: boolean;
}

function makeEntry(
  kind: 'equal' | 'add' | 'remove',
  content: string,
  oldLine?: number,
  newLine?: number
): LineDiffEntry {
  return {
    kind,
    type: kind,
    content,
    line: content,
    oldLine,
    newLine,
    oldLineNumber: oldLine,
    newLineNumber: newLine,
  };
}

/**
 * Computes an LCS-based line diff with a safe fallback for very large files.
 */
export function computeLineDiff(before: string, after: string): LineDiffEntry[] {
  const a = String(before || '').split('\n');
  const b = String(after || '').split('\n');

  if (a.length * b.length > 250_000) {
    const out: LineDiffEntry[] = [];
    const maxLen = Math.max(a.length, b.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (i < a.length && i < b.length && a[i] === b[i]) {
        out.push(makeEntry('equal', a[i], i + 1, i + 1));
      } else {
        if (i < a.length) out.push(makeEntry('remove', a[i], i + 1, undefined));
        if (i < b.length) out.push(makeEntry('add', b[i], undefined, i + 1));
      }
    }
    return out;
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const result: LineDiffEntry[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push(makeEntry('equal', a[i], i + 1, j + 1));
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push(makeEntry('remove', a[i], i + 1, undefined));
      i += 1;
    } else {
      result.push(makeEntry('add', b[j], undefined, j + 1));
      j += 1;
    }
  }
  while (i < m) {
    result.push(makeEntry('remove', a[i], i + 1, undefined));
    i += 1;
  }
  while (j < n) {
    result.push(makeEntry('add', b[j], undefined, j + 1));
    j += 1;
  }
  return result;
}

export function summarizeDiff(entries: LineDiffEntry[]): DiffSummary {
  let added = 0;
  let removed = 0;
  let unchanged = 0;
  for (const e of entries) {
    if (e.type === 'add') added += 1;
    else if (e.type === 'remove') removed += 1;
    else unchanged += 1;
  }
  return {
    added,
    removed,
    additions: added,
    deletions: removed,
    unchanged,
    hasChanges: added > 0 || removed > 0,
  };
}
