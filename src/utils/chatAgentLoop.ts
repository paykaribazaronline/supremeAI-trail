import type { AgentExecutionStep } from '../types';
import type { ExtractedVirtualProject } from './artifactStreamParser';
import { resolveApiUrl } from '../config/env';
import { getWorkspaceAuthHeaders } from './workspaceAuth';

export interface SandboxVerificationResult {
  passed: boolean;
  verified: boolean;
  needsRepair: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  step: AgentExecutionStep;
}

export function shouldVerifyProjectInAgentLoop(
  project: ExtractedVirtualProject | null | undefined,
  agentLoopEnabled: boolean
): boolean {
  if (!agentLoopEnabled || !project || !project.files.length) return false;
  return project.runtime === 'python' || project.runtime === 'node' || project.runtime === 'php';
}

export async function runSandboxVerificationStep(
  project: ExtractedVirtualProject
): Promise<SandboxVerificationResult> {
  const startedAt = Date.now();
  try {
    const res = await fetch(resolveApiUrl('/api/workspace/project-run'), {
      method: 'POST',
      headers: getWorkspaceAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        runtime: project.runtime,
        entryFile: project.entryFile,
        files: project.files,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      exitCode?: number;
      stdout?: string;
      stderr?: string;
      error?: string;
    } | null;

    const stdout = String(data?.stdout || '');
    const stderr = String(data?.stderr || data?.error || '');
    const exitCode = typeof data?.exitCode === 'number' ? data.exitCode : res.ok ? 0 : 1;
    const passed = res.ok && exitCode === 0 && !stderr.toLowerCase().includes('traceback');

    return {
      passed,
      verified: passed,
      needsRepair: !passed && Boolean(stderr.trim() || exitCode !== 0),
      stdout,
      stderr,
      exitCode,
      step: {
        id: `verify_${startedAt}`,
        label: passed
          ? `Verified ${project.entryFile} (${project.runtime})`
          : `Verification failed (${project.entryFile})`,
        tool: 'sandbox_verify',
        status: passed ? 'done' : 'error',
        detail: (passed ? stdout : stderr).split('\n')[0]?.slice(0, 120) || undefined,
        durationMs: Date.now() - startedAt,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      passed: false,
      verified: false,
      needsRepair: false,
      stdout: '',
      stderr: msg,
      exitCode: -1,
      step: {
        id: `verify_${startedAt}`,
        label: `Verification skipped (${project.entryFile})`,
        tool: 'sandbox_verify',
        status: 'done',
        detail: msg.slice(0, 120),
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
  return (
    `The generated project (${project.entryFile}, runtime: ${project.runtime}) failed sandbox verification.\n` +
    `Original request: ${originalPrompt}\n\n` +
    (stderr ? `STDERR:\n\`\`\`\n${stderr.slice(0, 3000)}\n\`\`\`\n\n` : '') +
    (stdout ? `STDOUT:\n\`\`\`\n${stdout.slice(0, 1500)}\n\`\`\`\n\n` : '') +
    `Please fix all errors and return the complete updated project files.`
  );
}
