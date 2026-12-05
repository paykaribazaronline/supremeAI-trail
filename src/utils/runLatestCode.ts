import type { ChatMessage } from '../types';
import { extractStreamingArtifact, extractVirtualProject } from './artifactStreamParser';
import { useWorkspaceStore } from '../stores/useWorkspaceStore';

/**
 * Finds the most recent runnable code artifact or virtual project in the chat
 * thread and opens it in the Workspace Dock.
 */
export type RunLatestCodeResult = 'project' | 'artifact' | 'none';

export function runLatestCodeFromMessages(messages?: ChatMessage[] | null): RunLatestCodeResult {
  if (!Array.isArray(messages) || messages.length === 0) return 'none';
  const ws = useWorkspaceStore.getState();

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const content = messages[i]?.content || '';
    if (!content) continue;

    const project = extractVirtualProject(content);
    if (project && project.files.length > 0) {
      ws.syncVirtualProject(project, { autoOpenDock: true, isFinal: true });
      ws.setActiveDockTab(project.runtime === 'web' ? 'preview' : 'sandbox');
      ws.setDockOpen(true);
      return 'project';
    }

    const artifact = extractStreamingArtifact(content);
    if (artifact && artifact.code.trim()) {
      ws.syncStreamingArtifact(artifact.code, artifact.lang, {
        targetTab: artifact.targetTab,
        autoOpenDock: true,
        isFinal: true,
      });
      ws.setActiveDockTab(artifact.targetTab || 'preview');
      ws.setDockOpen(true);
      return 'artifact';
    }
  }
  return 'none';
}
