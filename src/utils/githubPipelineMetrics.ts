export type GitHubBranchRef = string | { ref?: string; label?: string; sha?: string } | null | undefined;

export interface GitHubWorkflowRun {
  id: number | string;
  name?: string;
  display_title?: string;
  workflow_id?: number;
  head_branch?: string;
  head_sha?: string;
  status?: string;
  conclusion?: string | null;
  event?: string;
  run_number?: number;
  html_url?: string;
  created_at: string;
  updated_at?: string;
  run_started_at?: string;
  actor?: { login?: string; avatar_url?: string } | string;
  repo?: string;
}

export interface GitHubPullRequest {
  id: number | string;
  number: number;
  title: string;
  state: string;
  draft?: boolean;
  html_url?: string;
  user?: { login?: string } | string;
  head?: GitHubBranchRef;
  base?: GitHubBranchRef;
  created_at?: string;
  updated_at?: string;
  merged_at?: string | null;
  labels?: Array<string | { name?: string; color?: string }>;
  repo?: string;
}

export interface GitHubRunAnnotation {
  path?: string;
  startLine: number;
  title?: string;
  message: string;
}

export interface GitHubRunErrorLogsResponse {
  runId?: number | string;
  repo?: string;
  annotations: GitHubRunAnnotation[];
  stderrSnippet?: string;
  truncated?: boolean;
  reason?: string;
  failedJobs?: Array<{
    id?: number | string;
    name: string;
    conclusion?: string | null;
    htmlUrl?: string;
    html_url?: string;
    failedSteps: Array<{ name: string; conclusion?: string | null; number?: number }>;
    logExcerpt?: string;
  }>;
  summary?: string;
  error?: string;
}

export type RunOutcome = 'active' | 'success' | 'failure' | 'cancelled' | 'neutral';
export type PipelineHealthStatus = 'active' | 'healthy' | 'degraded' | 'failing' | 'empty' | 'unknown';
export type PipelineTrendDirection = 'improving' | 'declining' | 'stable' | 'insufficient';

export interface DeploymentTimelinePoint {
  id: number | string;
  name: string;
  branch: string;
  commitSha: string;
  headSha: string;
  shortSha: string;
  commitUrl: string | null;
  runUrl: string | null;
  status: string;
  conclusion: string | null;
  outcome: RunOutcome;
  durationMs: number | null;
  durationLabel: string;
  rollingSuccessRate: number | null;
  createdAt: string;
  runNumber?: number;
}

export interface DeploymentTrends {
  totalRuns: number;
  completedCount: number;
  finishedCount: number;
  successCount: number;
  succeededCount: number;
  failureCount: number;
  failedCount: number;
  cancelledCount: number;
  activeCount: number;
  successRatePercent: number | null;
  successRateDelta: number | null;
  trendDirection: PipelineTrendDirection;
  avgDurationMs: number | null;
  minDurationMs: number | null;
  maxDurationMs: number | null;
  latestDurationMs: number | null;
  overallHealth: PipelineHealthStatus;
  timeline: DeploymentTimelinePoint[];
  activeLeadRun: DeploymentTimelinePoint | null;
}

export interface DurationAlertState {
  exceeded: boolean;
  severity: 'ok' | 'warning' | 'critical';
  avgDurationMs: number | null;
  thresholdMs: number;
  overageMs: number;
  overagePercent: number;
}

export const DEFAULT_DURATION_THRESHOLD_MS = 5 * 60 * 1000;
export const DURATION_THRESHOLD_PRESETS_MS = [
  2 * 60 * 1000,
  5 * 60 * 1000,
  10 * 60 * 1000,
  15 * 60 * 1000,
];

export function isRunActive(run: Pick<GitHubWorkflowRun, 'status'>): boolean {
  const s = String(run.status || '').toLowerCase();
  return s === 'in_progress' || s === 'queued' || s === 'waiting' || s === 'pending' || s === 'requested';
}

export function classifyRunOutcome(run: Pick<GitHubWorkflowRun, 'status' | 'conclusion'>): RunOutcome {
  if (isRunActive(run)) return 'active';
  const c = String(run.conclusion || '').toLowerCase();
  if (c === 'success') return 'success';
  if (c === 'failure' || c === 'timed_out' || c === 'startup_failure' || c === 'action_required') {
    return 'failure';
  }
  if (c === 'cancelled' || c === 'skipped') return 'cancelled';
  return 'neutral';
}

export function formatShortCommitSha(sha?: string | null): string {
  const s = String(sha || '').trim();
  return s ? s.slice(0, 7) : '-------';
}

export function extractRepoFromGitHubUrl(rawUrl?: string | null): string | null {
  const match = String(rawUrl || '').match(/github\.com\/([^/\s]+\/[^/\s#?]+)/i);
  return match ? match[1].replace(/\.git$/i, '') : null;
}

export function buildGitHubCommitUrl(
  repo?: string | null,
  sha?: string | null,
  fallbackRunUrl?: string | null
): string | null {
  const cleanSha = String(sha || '').trim();
  if (!cleanSha) return null;
  const cleanRepo = String(repo || '').trim() || extractRepoFromGitHubUrl(fallbackRunUrl) || '';
  if (!cleanRepo || !cleanRepo.includes('/')) return null;
  return `https://github.com/${cleanRepo}/commit/${encodeURIComponent(cleanSha)}`;
}

export function computeRunDurationMs(run: GitHubWorkflowRun, nowMs = Date.now()): number | null {
  const startRaw = run.run_started_at || run.created_at;
  if (!startRaw) return null;
  const start = Date.parse(startRaw);
  if (!Number.isFinite(start)) return null;
  const end = isRunActive(run)
    ? nowMs
    : run.updated_at
      ? Date.parse(run.updated_at)
      : nowMs;
  if (!Number.isFinite(end)) return null;
  return Math.max(0, end - start);
}

export function formatPipelineDuration(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '—';
  const totalSecs = Math.round(ms / 1000);
  if (totalSecs < 60) return `${totalSecs}s`;
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

export function evaluateDurationAlert(
  avgDurationMs: number | null,
  thresholdMs = DEFAULT_DURATION_THRESHOLD_MS
): DurationAlertState {
  const safeThreshold = Math.max(1000, thresholdMs || DEFAULT_DURATION_THRESHOLD_MS);
  if (avgDurationMs === null || !Number.isFinite(avgDurationMs) || avgDurationMs <= safeThreshold) {
    return {
      exceeded: false,
      severity: 'ok',
      avgDurationMs,
      thresholdMs: safeThreshold,
      overageMs: 0,
      overagePercent: 0,
    };
  }
  const overageMs = Math.max(0, avgDurationMs - safeThreshold);
  const overagePercent = Math.round((overageMs / safeThreshold) * 100);
  return {
    exceeded: true,
    severity: overagePercent >= 50 ? 'critical' : 'warning',
    avgDurationMs,
    thresholdMs: safeThreshold,
    overageMs,
    overagePercent,
  };
}

export function computeDeploymentTrends(
  runs: GitHubWorkflowRun[],
  nowMs = Date.now(),
  fallbackRepo?: string
): DeploymentTrends {
  const recent = [...runs]
    .sort((a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || ''))
    .slice(0, 10)
    .reverse();

  let completedCount = 0;
  let successCount = 0;
  let failureCount = 0;
  let cancelledCount = 0;
  let activeCount = 0;
  const completedDurations: number[] = [];
  const completedOutcomes: boolean[] = [];
  let activeLeadRun: DeploymentTimelinePoint | null = null;

  const timeline: DeploymentTimelinePoint[] = recent.map((run) => {
    const outcome = classifyRunOutcome(run);
    const durationMs = computeRunDurationMs(run, nowMs);
    if (outcome === 'active') {
      activeCount += 1;
    } else if (outcome === 'success') {
      completedCount += 1;
      successCount += 1;
      completedOutcomes.push(true);
      if (durationMs !== null) completedDurations.push(durationMs);
    } else if (outcome === 'failure') {
      completedCount += 1;
      failureCount += 1;
      completedOutcomes.push(false);
      if (durationMs !== null) completedDurations.push(durationMs);
    } else if (outcome === 'cancelled') {
      cancelledCount += 1;
    }

    const repoSlug = run.repo || extractRepoFromGitHubUrl(run.html_url) || fallbackRepo || '';
    const headSha = run.head_sha || '';
    const point: DeploymentTimelinePoint = {
      id: run.id,
      name: run.name || run.display_title || 'Workflow',
      branch: run.head_branch || 'main',
      commitSha: headSha,
      headSha,
      shortSha: formatShortCommitSha(headSha),
      commitUrl: buildGitHubCommitUrl(repoSlug, headSha, run.html_url),
      runUrl: run.html_url || null,
      status: run.status || 'completed',
      conclusion: run.conclusion ?? null,
      outcome,
      durationMs,
      durationLabel: formatPipelineDuration(durationMs),
      rollingSuccessRate:
        completedCount > 0 ? Math.round((successCount / completedCount) * 100) : null,
      createdAt: run.created_at || '',
      runNumber: run.run_number,
    };
    if (outcome === 'active') activeLeadRun = point;
    return point;
  });

  const successRatePercent =
    completedCount > 0 ? Math.round((successCount / completedCount) * 100) : null;

  let trendDirection: PipelineTrendDirection = 'insufficient';
  let successRateDelta: number | null = null;
  if (completedOutcomes.length >= 2) {
    const mid = Math.floor(completedOutcomes.length / 2);
    const firstHalf = completedOutcomes.slice(0, mid);
    const secondHalf = completedOutcomes.slice(mid);
    const r1 = (firstHalf.filter(Boolean).length / firstHalf.length) * 100;
    const r2 = (secondHalf.filter(Boolean).length / secondHalf.length) * 100;
    successRateDelta = Math.round(r2 - r1);
    if (successRateDelta >= 5) trendDirection = 'improving';
    else if (successRateDelta <= -5) trendDirection = 'declining';
    else trendDirection = 'stable';
  }

  const avgDurationMs =
    completedDurations.length > 0
      ? Math.round(completedDurations.reduce((a, b) => a + b, 0) / completedDurations.length)
      : null;
  const minDurationMs = completedDurations.length > 0 ? Math.min(...completedDurations) : null;
  const maxDurationMs = completedDurations.length > 0 ? Math.max(...completedDurations) : null;
  const latestDurationMs =
    completedDurations.length > 0 ? completedDurations[completedDurations.length - 1] : null;

  let overallHealth: PipelineHealthStatus = 'unknown';
  if (recent.length === 0) overallHealth = 'empty';
  else if (activeCount > 0) overallHealth = 'active';
  else if (successRatePercent !== null && successRatePercent >= 80) overallHealth = 'healthy';
  else if (successRatePercent !== null && successRatePercent >= 50) overallHealth = 'degraded';
  else if (failureCount > 0) overallHealth = 'failing';

  return {
    totalRuns: recent.length,
    completedCount,
    finishedCount: completedCount,
    successCount,
    succeededCount: successCount,
    failureCount,
    failedCount: failureCount,
    cancelledCount,
    activeCount,
    successRatePercent,
    successRateDelta,
    trendDirection,
    avgDurationMs,
    minDurationMs,
    maxDurationMs,
    latestDurationMs,
    overallHealth,
    timeline,
    activeLeadRun,
  };
}
