import type { ProjectBuildStatus, UserProject } from '../types';

export interface GitHubRepoSlug {
  owner: string;
  repo: string;
  fullName: string;
  normalizedUrl: string;
}

const GITHUB_SLUG_RE =
  /^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/.*)?$/i;

export function parseGitHubRepoSlug(repoUrl?: string | null): GitHubRepoSlug | null {
  const raw = String(repoUrl || '').trim();
  if (!raw) return null;
  const match = raw.match(GITHUB_SLUG_RE);
  if (!match) return null;
  const owner = match[1];
  const repo = match[2].replace(/\.git$/i, '');
  if (!owner || !repo || owner.includes('..') || repo.includes('..')) return null;
  return {
    owner,
    repo,
    fullName: `${owner}/${repo}`,
    normalizedUrl: `https://github.com/${owner}/${repo}`,
  };
}

export function sanitizeExternalRepoUrl(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildGitHubOpenUrl(repoUrl?: string | null, branch?: string | null): string | undefined {
  const parsed = parseGitHubRepoSlug(repoUrl);
  if (!parsed) return sanitizeExternalRepoUrl(repoUrl) ?? undefined;
  const safeBranch = String(branch || '').trim();
  if (safeBranch && safeBranch !== 'main' && safeBranch !== 'master') {
    return `https://github.com/${parsed.owner}/${parsed.repo}/tree/${encodeURIComponent(safeBranch)}`;
  }
  return `https://github.com/${parsed.owner}/${parsed.repo}`;
}

export function buildGitHubForkUrl(repoUrl?: string | null): string | null {
  const parsed = parseGitHubRepoSlug(repoUrl);
  if (!parsed) return null;
  return `https://github.com/${parsed.owner}/${parsed.repo}/fork`;
}

export function mapWorkflowRunToBuildStatus(run?: {
  status?: string | null;
  conclusion?: string | null;
} | null): ProjectBuildStatus {
  if (!run) return 'unknown';
  const status = String(run.status || '').toLowerCase();
  const conclusion = String(run.conclusion || '').toLowerCase();
  if (status === 'in_progress' || status === 'queued' || status === 'waiting' || status === 'pending') {
    return 'building';
  }
  if (conclusion === 'success') return 'passing';
  if (
    conclusion === 'failure' ||
    conclusion === 'timed_out' ||
    conclusion === 'cancelled' ||
    conclusion === 'action_required'
  ) {
    return 'failing';
  }
  return 'unknown';
}

export function createForkedProjectPayload(
  source: Pick<UserProject, 'name' | 'description' | 'repoUrl' | 'branch' | 'language'>,
  targetOwner?: string
): Omit<UserProject, 'id' | 'lastSynced' | 'stars' | 'aiReviewStatus'> {
  const slug = parseGitHubRepoSlug(source.repoUrl);
  const forkName = `${source.name}-fork`;
  const repoUrl =
    slug && targetOwner
      ? `https://github.com/${targetOwner}/${slug.repo}`
      : source.repoUrl;
  return {
    name: forkName,
    description: source.description || `Forked from ${source.name}`,
    repoUrl,
    branch: source.branch || 'main',
    language: source.language || 'TypeScript',
    forkedFrom: slug ? slug.fullName : source.repoUrl,
  };
}
