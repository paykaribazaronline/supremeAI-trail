export interface DiffLine {
  kind: 'context' | 'add' | 'remove';
  type: 'context' | 'add' | 'remove';
  content: string;
  oldLine?: number;
  newLine?: number;
  oldLineNumber?: number;
  newLineNumber?: number;
}

function makeLine(
  kind: 'context' | 'add' | 'remove',
  content: string,
  oldLine?: number,
  newLine?: number
): DiffLine {
  return {
    kind,
    type: kind,
    content,
    oldLine,
    newLine,
    oldLineNumber: oldLine,
    newLineNumber: newLine,
  };
}

export function computeLineDiff(before: string, after: string): DiffLine[] {
  const a = String(before || '').split('\n');
  const b = String(after || '').split('\n');
  const m = a.length;
  const n = b.length;

  if (m * n > 400_000) {
    const out: DiffLine[] = [];
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i += 1) {
      if (i < m && i < n && a[i] === b[i]) {
        out.push(makeLine('context', a[i], i + 1, i + 1));
      } else {
        if (i < m) out.push(makeLine('remove', a[i], i + 1, undefined));
        if (i < n) out.push(makeLine('add', b[i], undefined, i + 1));
      }
    }
    return out;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const diff: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      diff.push(makeLine('context', a[i], i + 1, j + 1));
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push(makeLine('remove', a[i], i + 1, undefined));
      i += 1;
    } else {
      diff.push(makeLine('add', b[j], undefined, j + 1));
      j += 1;
    }
  }
  while (i < m) {
    diff.push(makeLine('remove', a[i], i + 1, undefined));
    i += 1;
  }
  while (j < n) {
    diff.push(makeLine('add', b[j], undefined, j + 1));
    j += 1;
  }
  return diff;
}

export function summarizeDiff(lines: ReadonlyArray<DiffLine>): {
  additions: number;
  deletions: number;
  hasChanges: boolean;
  added: number;
  removed: number;
  unchanged: number;
} {
  let additions = 0;
  let deletions = 0;
  let unchanged = 0;
  for (const line of lines) {
    if (line.kind === 'add') additions += 1;
    else if (line.kind === 'remove') deletions += 1;
    else unchanged += 1;
  }
  return {
    additions,
    deletions,
    hasChanges: additions > 0 || deletions > 0,
    added: additions,
    removed: deletions,
    unchanged,
  };
}
