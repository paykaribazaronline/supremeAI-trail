import type { ChatMessage } from '../types';
import { extractStreamingArtifact, extractVirtualProject } from './artifactStreamParser';
import { useWorkspaceStore } from '../stores/useWorkspaceStore';

/**
 * বাংলা মন্তব্য: সাম্প্রতিক অ্যাসিস্ট্যান্ট মেসেজ থেকে সর্বশেষ কোড বা প্রজেক্ট খুঁজে ওয়ার্কস্পেসে রান করে।
 */
export function runLatestCodeFromMessages(
  messages?: ReadonlyArray<ChatMessage> | null
): 'project' | 'artifact' | 'none' {
  if (!Array.isArray(messages) || messages.length === 0) return 'none';
  const ws = useWorkspaceStore.getState();

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (msg.role !== 'assistant' || !msg.content) continue;

    const project = extractVirtualProject(msg.content);
    if (project && project.files.length > 0) {
      ws.syncVirtualProject(project, { autoOpenDock: true, isFinal: true });
      return 'project';
    }

    const artifact = extractStreamingArtifact(msg.content);
    if (artifact && artifact.code.trim()) {
      ws.syncStreamingArtifact(artifact.code, artifact.lang, {
        targetTab: artifact.targetTab,
        autoOpenDock: true,
        isFinal: true,
      });
      return 'artifact';
    }
  }
  return 'none';
}
