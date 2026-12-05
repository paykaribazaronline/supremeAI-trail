export type PipelineHealthStatus =
  | 'healthy'
  | 'degraded'
  | 'failing'
  | 'active'
  | 'idle'
  | 'empty';

export interface GitHubWorkflowRun {
  id: number;
  name?: string;
  display_title?: string;
  workflow_id?: number;
  head_branch?: string;
  head_sha?: string;
  event?: string;
  status?: string;
  conclusion?: string | null;
  created_at?: string;
  updated_at?: string;
  run_started_at?: string;
  html_url?: string;
  repo?: string;
  run_number?: number;
}

export interface GitHubBranchRef {
  name?: string;
  ref?: string;
  label?: string;
  sha?: string;
  protected?: boolean;
  commit?: { sha?: string; url?: string };
  repo?: string;
}

export interface GitHubPullRequest {
  id?: number;
  number: number;
  title: string;
  state?: string;
  draft?: boolean;
  html_url?: string;
  created_at?: string;
  updated_at?: string;
  repo?: string;
  user?: { login?: string; avatar_url?: string } | string;
  head?: string | GitHubBranchRef | null;
  base?: string | GitHubBranchRef | null;
  labels?: Array<{ name?: string; color?: string }>;
}

export interface GitHubRunErrorAnnotation {
  path: string;
  startLine: number;
  endLine?: number;
  level?: string;
  title?: string;
  message: string;
}

export interface GitHubRunErrorLogsResponse {
  runId?: number;
  repo?: string;
  annotations: GitHubRunErrorAnnotation[];
  stderrSnippet: string;
  truncated?: boolean;
  reason?: string;
  failedJobs?: Array<{
    id?: number;
    name: string;
    conclusion?: string | null;
    html_url?: string;
    failedSteps?: Array<{ name: string; conclusion?: string | null; number?: number }>;
    logExcerpt?: string;
  }>;
  summary?: string;
  error?: string;
}

export interface DeploymentTimelinePoint {
  id: number;
  label: string;
  outcome: 'success' | 'failure' | 'cancelled' | 'active' | 'neutral';
  durationMs: number | null;
  rollingSuccessRate: number | null;
  createdAt: string;
  htmlUrl?: string;
  headBranch?: string;
}

export interface DeploymentTrendsSummary {
  totalRuns: number;
  completedCount: number;
  successCount: number;
  failureCount: number;
  cancelledCount: number;
  activeCount: number;
  successRate: number | null;
  successRatePercent: number | null;
  successRateDelta: number | null;
  avgDurationMs: number | null;
  latestDurationMs: number | null;
  minDurationMs: number | null;
  maxDurationMs: number | null;
  overallHealth: PipelineHealthStatus;
  trendDirection: 'improving' | 'stable' | 'declining' | 'insufficient';
  activeLeadRun: {
    id: number;
    name: string;
    branch: string;
    durationMs: number;
    durationLabel: string;
  } | null;
  timeline: DeploymentTimelinePoint[];
  scopeRepo: string;
}

export const DEFAULT_DURATION_THRESHOLD_MS = 5 * 60_000;
export const DURATION_THRESHOLD_PRESETS_MS: number[] = [
  2 * 60_000,
  5 * 60_000,
  10 * 60_000,
  15 * 60_000,
];

export function isRunActive(run: Pick<GitHubWorkflowRun, 'status'>): boolean {
  const s = String(run.status || '').toLowerCase();
  return (
    s === 'in_progress' ||
    s === 'queued' ||
    s === 'waiting' ||
    s === 'pending' ||
    s === 'requested'
  );
}

export function classifyRunOutcome(
  run: Pick<GitHubWorkflowRun, 'status' | 'conclusion'>
): 'success' | 'failure' | 'cancelled' | 'active' | 'neutral' {
  if (isRunActive(run)) return 'active';
  const c = String(run.conclusion || '').toLowerCase();
  if (c === 'success') return 'success';
  if (c === 'failure' || c === 'timed_out' || c === 'startup_failure' || c === 'action_required') {
    return 'failure';
  }
  if (c === 'cancelled' || c === 'skipped') return 'cancelled';
  return 'neutral';
}

export function computeRunDurationMs(
  run: Pick<GitHubWorkflowRun, 'status' | 'created_at' | 'run_started_at' | 'updated_at'>,
  nowMs: number = Date.now()
): number | null {
  const startRaw = run.run_started_at || run.created_at;
  if (!startRaw) return null;
  const startMs = Date.parse(startRaw);
  if (!Number.isFinite(startMs)) return null;
  const endMs = isRunActive(run)
    ? nowMs
    : run.updated_at
      ? Date.parse(run.updated_at)
      : nowMs;
  if (!Number.isFinite(endMs)) return null;
  return Math.max(0, endMs - startMs);
}

export function formatPipelineDuration(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '—';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

export function formatShortCommitSha(sha?: string | null): string {
  const clean = String(sha || '').trim();
  return clean ? clean.slice(0, 7) : '—';
}

export function extractRepoFromGitHubUrl(url?: string | null): string {
  const raw = String(url || '').trim();
  const match = raw.match(/github\.com\/([^/\s]+\/[^/\s#?]+)/i);
  return match ? match[1] : '';
}

export function buildGitHubCommitUrl(
  repo?: string | null,
  sha?: string | null,
  fallbackHtmlUrl?: string | null
): string | null {
  const cleanSha = String(sha || '').trim();
  const slug = String(repo || '').trim() || extractRepoFromGitHubUrl(fallbackHtmlUrl);
  if (slug && cleanSha) {
    return `https://github.com/${slug}/commit/${cleanSha}`;
  }
  return fallbackHtmlUrl || null;
}

export function evaluateDurationAlert(
  avgDurationMs: number | null,
  thresholdMs: number = DEFAULT_DURATION_THRESHOLD_MS
): {
  exceeded: boolean;
  severity: 'ok' | 'warning' | 'critical';
  avgDurationMs: number | null;
  thresholdMs: number;
  overageMs: number;
  overagePercent: number;
} {
  const safeThreshold = Math.max(30_000, thresholdMs || DEFAULT_DURATION_THRESHOLD_MS);
  if (avgDurationMs === null || !Number.isFinite(avgDurationMs)) {
    return {
      exceeded: false,
      severity: 'ok',
      avgDurationMs: null,
      thresholdMs: safeThreshold,
      overageMs: 0,
      overagePercent: 0,
    };
  }
  const overageMs = Math.max(0, avgDurationMs - safeThreshold);
  const overagePercent = Math.round((overageMs / safeThreshold) * 100);
  const exceeded = avgDurationMs > safeThreshold;
  const severity: 'ok' | 'warning' | 'critical' = !exceeded
    ? 'ok'
    : overagePercent >= 50
      ? 'critical'
      : 'warning';
  return {
    exceeded,
    severity,
    avgDurationMs,
    thresholdMs: safeThreshold,
    overageMs,
    overagePercent,
  };
}

export function computeDeploymentTrends(
  runs: ReadonlyArray<GitHubWorkflowRun>,
  nowMs: number = Date.now(),
  scopeRepo = ''
): DeploymentTrendsSummary {
  const scoped = scopeRepo
    ? runs.filter((r) => (r.repo || extractRepoFromGitHubUrl(r.html_url)) === scopeRepo)
    : [...runs];

  let successCount = 0;
  let failureCount = 0;
  let cancelledCount = 0;
  let activeCount = 0;
  const durations: number[] = [];
  let activeLeadRun: DeploymentTrendsSummary['activeLeadRun'] = null;

  const rawPoints: Array<{
    id: number;
    label: string;
    outcome: DeploymentTimelinePoint['outcome'];
    durationMs: number | null;
    createdAt: string;
    htmlUrl?: string;
    headBranch?: string;
  }> = scoped.slice(0, 16).map((run) => {
    const outcome = classifyRunOutcome(run);
    const durationMs = computeRunDurationMs(run, nowMs);
    if (outcome === 'success') successCount += 1;
    else if (outcome === 'failure') failureCount += 1;
    else if (outcome === 'cancelled') cancelledCount += 1;
    else if (outcome === 'active') {
      activeCount += 1;
      if (!activeLeadRun && durationMs !== null) {
        activeLeadRun = {
          id: run.id,
          name: run.name || run.display_title || `Run #${run.run_number || run.id}`,
          branch: run.head_branch || 'main',
          durationMs,
          durationLabel: formatPipelineDuration(durationMs),
        };
      }
    }
    if (durationMs !== null && outcome !== 'active') {
      durations.push(durationMs);
    }
    return {
      id: run.id,
      label: run.name || run.display_title || `#${run.run_number || run.id}`,
      outcome,
      durationMs,
      createdAt: run.created_at || '',
      htmlUrl: run.html_url,
      headBranch: run.head_branch,
    };
  });

  for (let i = 16; i < scoped.length; i += 1) {
    const run = scoped[i];
    const outcome = classifyRunOutcome(run);
    const durationMs = computeRunDurationMs(run, nowMs);
    if (outcome === 'success') successCount += 1;
    else if (outcome === 'failure') failureCount += 1;
    else if (outcome === 'cancelled') cancelledCount += 1;
    else if (outcome === 'active') activeCount += 1;
    if (durationMs !== null && outcome !== 'active') durations.push(durationMs);
  }

  const chronological = [...rawPoints].reverse();
  let runningSuccess = 0;
  let runningDecisive = 0;
  const timeline: DeploymentTimelinePoint[] = chronological.map((pt) => {
    if (pt.outcome === 'success') {
      runningSuccess += 1;
      runningDecisive += 1;
    } else if (pt.outcome === 'failure') {
      runningDecisive += 1;
    }
    return {
      ...pt,
      rollingSuccessRate:
        runningDecisive > 0 ? Math.round((runningSuccess / runningDecisive) * 100) : null,
    };
  });

  const completedCount = successCount + failureCount + cancelledCount;
  const decisive = successCount + failureCount;
  const successRate = decisive > 0 ? Math.round((successCount / decisive) * 100) : null;
  const avgDurationMs =
    durations.length > 0
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : null;
  const latestDurationMs = durations.length > 0 ? durations[0] : null;
  const minDurationMs = durations.length > 0 ? Math.min(...durations) : null;
  const maxDurationMs = durations.length > 0 ? Math.max(...durations) : null;

  let overallHealth: PipelineHealthStatus = scoped.length === 0 ? 'empty' : 'idle';
  if (activeCount > 0) overallHealth = 'active';
  else if (failureCount > 0 && (successRate === null || successRate < 50)) overallHealth = 'failing';
  else if (failureCount > 0) overallHealth = 'degraded';
  else if (successCount > 0) overallHealth = 'healthy';

  let trendDirection: DeploymentTrendsSummary['trendDirection'] = 'insufficient';
  let successRateDelta: number | null = null;
  if (decisive >= 4) {
    const mid = Math.floor(rawPoints.length / 2);
    const recent = rawPoints.slice(0, mid);
    const older = rawPoints.slice(mid);
    const rate = (arr: typeof rawPoints) => {
      const s = arr.filter((x) => x.outcome === 'success').length;
      const f = arr.filter((x) => x.outcome === 'failure').length;
      return s + f > 0 ? (s / (s + f)) * 100 : 50;
    };
    const delta = Math.round(rate(recent) - rate(older));
    successRateDelta = delta;
    trendDirection = delta > 10 ? 'improving' : delta < -10 ? 'declining' : 'stable';
  }

  return {
    totalRuns: scoped.length,
    completedCount,
    successCount,
    failureCount,
    cancelledCount,
    activeCount,
    successRate,
    successRatePercent: successRate,
    successRateDelta,
    avgDurationMs,
    latestDurationMs,
    minDurationMs,
    maxDurationMs,
    overallHealth,
    trendDirection,
    activeLeadRun,
    timeline,
    scopeRepo,
  };
}
