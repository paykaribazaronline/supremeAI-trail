import type { ProjectBuildStatus, UserProject } from '../types';

export interface ParsedGitHubRepo {
  owner: string;
  repo: string;
  slug: string;
  normalizedUrl: string;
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

export function parseGitHubRepoSlug(repoUrl?: string | null): ParsedGitHubRepo | null {
  const raw = String(repoUrl || '').trim();
  if (!raw) return null;

  const sshMatch = raw.match(/^git@github\.com:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/i);
  if (sshMatch) {
    const owner = sshMatch[1];
    const repo = sshMatch[2];
    return {
      owner,
      repo,
      slug: `${owner}/${repo}`,
      normalizedUrl: `https://github.com/${owner}/${repo}`,
    };
  }

  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(withProto);
    if (parsed.hostname.toLowerCase() !== 'github.com' && parsed.hostname.toLowerCase() !== 'www.github.com') {
      return null;
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 2) return null;
    const owner = segments[0];
    const repo = segments[1].replace(/\.git$/i, '');
    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return null;
    if (owner === '..' || repo === '..') return null;
    return {
      owner,
      repo,
      slug: `${owner}/${repo}`,
      normalizedUrl: `https://github.com/${owner}/${repo}`,
    };
  } catch {
    return null;
  }
}

export function buildGitHubOpenUrl(repoUrl?: string | null, branch?: string | null): string | null {
  const parsed = parseGitHubRepoSlug(repoUrl);
  if (parsed) {
    const cleanBranch = String(branch || '').trim();
    return cleanBranch && cleanBranch !== 'main'
      ? `${parsed.normalizedUrl}/tree/${encodeURIComponent(cleanBranch)}`
      : parsed.normalizedUrl;
  }
  return sanitizeExternalRepoUrl(repoUrl);
}

export function buildGitHubForkUrl(repoUrl?: string | null): string | null {
  const parsed = parseGitHubRepoSlug(repoUrl);
  return parsed ? `${parsed.normalizedUrl}/fork` : null;
}

export function mapWorkflowRunToBuildStatus(
  run?: { status?: string; conclusion?: string | null } | null
): ProjectBuildStatus {
  if (!run) return 'unknown';
  const status = String(run.status || '').toLowerCase();
  if (status === 'in_progress' || status === 'queued' || status === 'waiting' || status === 'pending') {
    return 'building';
  }
  const conclusion = String(run.conclusion || '').toLowerCase();
  if (conclusion === 'success') return 'passing';
  if (conclusion === 'failure' || conclusion === 'timed_out' || conclusion === 'startup_failure') {
    return 'failing';
  }
  return 'unknown';
}

export function createForkedProjectPayload(
  source: Pick<UserProject, 'name' | 'repoUrl' | 'branch' | 'language' | 'description' | 'provider'>,
  githubHandle?: string
): Omit<UserProject, 'id' | 'lastSynced' | 'stars' | 'aiReviewStatus'> {
  const parsed = parseGitHubRepoSlug(source.repoUrl);
  const owner = (githubHandle || '').trim() || parsed?.owner || 'my-workspace';
  const forkedName = source.name.endsWith('-fork') ? source.name : `${source.name}-fork`;
  const repoUrl = parsed
    ? `https://github.com/${owner}/${parsed.repo}`
    : source.repoUrl;

  return {
    name: forkedName,
    repoUrl,
    branch: source.branch || 'main',
    language: source.language || 'TypeScript',
    description: source.description || `Forked from ${source.name}`,
    provider: source.provider || 'github',
    buildStatus: 'unknown',
  };
}
