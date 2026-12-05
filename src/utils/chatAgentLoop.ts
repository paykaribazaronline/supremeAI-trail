import type { AgentExecutionStep } from '../types';
import type { ExtractedVirtualProject } from './artifactStreamParser';
import { resolveApiUrl } from '../config/env';
import { nativeOrBrowserFetch } from '../bridge/platform';
import { getWorkspaceAuthHeaders } from './workspaceAuth';

export interface SandboxVerificationResult {
  verified: boolean;
  needsRepair: boolean;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  step: AgentExecutionStep;
}

export function shouldVerifyProjectInAgentLoop(
  project: ExtractedVirtualProject | null | undefined,
  agentLoopEnabled: boolean
): boolean {
  if (!agentLoopEnabled || !project || project.files.length === 0) return false;
  return project.runtime === 'python' || project.runtime === 'node';
}

export async function runSandboxVerificationStep(
  project: ExtractedVirtualProject
): Promise<SandboxVerificationResult> {
  const startedAt = Date.now();
  try {
    const res = await nativeOrBrowserFetch(resolveApiUrl('/api/workspace/project-run'), {
      method: 'POST',
      headers: getWorkspaceAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        runtime: project.runtime,
        entryFile: project.entryFile,
        files: project.files.map((f) => ({ path: f.path, content: f.content })),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      stdout?: string;
      stderr?: string;
      exitCode?: number | null;
      error?: string;
    };
    const stdout = String(data.stdout || '');
    const stderr = String(data.stderr || data.error || '');
    const exitCode = typeof data.exitCode === 'number' ? data.exitCode : res.ok ? 0 : 1;
    const verified = Boolean(res.ok && (data.ok ?? exitCode === 0));

    return {
      verified,
      needsRepair: !verified && Boolean(stderr.trim()),
      stdout,
      stderr,
      exitCode,
      step: {
        id: `step_verify_${startedAt}`,
        label: verified
          ? `Verified ${project.entryFile} (${project.runtime})`
          : `Verification found issues in ${project.entryFile}`,
        tool: 'sandbox_verify',
        status: verified ? 'done' : 'error',
        detail: verified ? stdout.slice(0, 120) : stderr.slice(0, 160),
        durationMs: Date.now() - startedAt,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Sandbox runner unavailable';
    return {
      verified: false,
      needsRepair: false,
      stdout: '',
      stderr: msg,
      exitCode: null,
      step: {
        id: `step_verify_${startedAt}`,
        label: `Skipped sandbox verify (${project.entryFile})`,
        tool: 'sandbox_verify',
        status: 'done',
        detail: msg,
        durationMs: Date.now() - startedAt,
      },
    };
  }
}

export function buildAutoRepairPrompt(
  originalPrompt: string,
  project: ExtractedVirtualProject,
  stderr: string,
  stdout = ''
): string {
  return [
    `The generated ${project.runtime} project (entry: ${project.entryFile}) failed verification.`,
    `Original request: ${originalPrompt}`,
    '',
    'Stderr:',
    '```',
    stderr.slice(0, 3000),
    '```',
    ...(stdout.trim() ? ['', 'Stdout:', '```', stdout.slice(0, 1000), '```'] : []),
    '',
    'Return the complete corrected project files so the error is resolved cleanly.',
  ].join('\n');
}
