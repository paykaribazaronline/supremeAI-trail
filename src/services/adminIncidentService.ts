import { apiClient, ApiError } from './apiClient';
import type {
  AdminIncident,
  CreateIncidentInput,
  IncidentSeverity,
  IncidentStatus,
  UpdateIncidentInput,
} from '../types/incidents';

const LOCAL_INCIDENTS_KEY = 'supremeai_admin_incidents_v1';

export interface IncidentsLoadResult {
  incidents: AdminIncident[];
  source: 'live' | 'local';
  lastUpdatedMs: number;
}

export interface IncidentMutationResult {
  incident: AdminIncident;
  source: 'live' | 'local';
}

function readLocalIncidents(): AdminIncident[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_INCIDENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AdminIncident[]) : [];
  } catch {
    return [];
  }
}

function writeLocalIncidents(list: AdminIncident[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_INCIDENTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

function isFallbackEligibleError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 404 || err.status === 501 || err.status === 502 || err.status === 503 || err.status === 0;
  }
  if (err instanceof TypeError) return true;
  return false;
}

function localId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export const adminIncidentService = {
  getCached(): AdminIncident[] {
    return readLocalIncidents();
  },

  async list(): Promise<IncidentsLoadResult> {
    try {
      const res = await apiClient.get<{ incidents?: AdminIncident[] }>('/api/admin/incidents');
      const incidents = Array.isArray(res.incidents) ? res.incidents : [];
      writeLocalIncidents(incidents);
      return { incidents, source: 'live', lastUpdatedMs: Date.now() };
    } catch (err) {
      if (!isFallbackEligibleError(err)) throw err;
      return {
        incidents: readLocalIncidents(),
        source: 'local',
        lastUpdatedMs: Date.now(),
      };
    }
  },

  async create(input: CreateIncidentInput, actor = 'admin'): Promise<IncidentMutationResult> {
    try {
      const res = await apiClient.post<{ incident: AdminIncident }>('/api/admin/incidents', input);
      return { incident: res.incident, source: 'live' };
    } catch (err) {
      if (!isFallbackEligibleError(err)) throw err;
      const now = new Date().toISOString();
      const incident: AdminIncident = {
        id: localId('inc'),
        title: input.title.trim(),
        description: (input.description || '').trim(),
        status: 'open',
        severity: input.severity,
        service: (input.service || 'platform').trim() || 'platform',
        assignee: input.assignee?.trim() || null,
        sourceAlertId: input.sourceAlertId ?? null,
        createdAt: now,
        updatedAt: now,
        acknowledgedAt: null,
        acknowledgedBy: null,
        mitigatedAt: null,
        mitigatedBy: null,
        resolvedAt: null,
        resolvedBy: null,
        resolutionNotes: null,
        timeline: [
          {
            id: localId('tl'),
            at: now,
            actor,
            action: 'created',
            toStatus: 'open',
            note: input.description?.trim() || undefined,
          },
        ],
      };
      const existing = readLocalIncidents();
      writeLocalIncidents([incident, ...existing]);
      return { incident, source: 'local' };
    }
  },

  async update(
    id: string,
    patch: UpdateIncidentInput,
    actor = 'admin'
  ): Promise<IncidentMutationResult> {
    try {
      const res = await apiClient.patch<{ incident: AdminIncident }>(
        `/api/admin/incidents/${encodeURIComponent(id)}`,
        patch
      );
      return { incident: res.incident, source: 'live' };
    } catch (err) {
      if (!isFallbackEligibleError(err)) throw err;
      const existing = readLocalIncidents();
      const idx = existing.findIndex((i) => i.id === id);
      if (idx === -1) throw new Error('Incident not found', { cause: err });
      const current = existing[idx];
      const now = new Date().toISOString();
      const nextTimeline = [...current.timeline];
      const updated: AdminIncident = { ...current, updatedAt: now };

      if (patch.status && patch.status !== current.status) {
        const fromStatus: IncidentStatus = current.status;
        const toStatus: IncidentStatus = patch.status;
        updated.status = toStatus;
        if (toStatus === 'acknowledged') {
          updated.acknowledgedAt = updated.acknowledgedAt ?? now;
          updated.acknowledgedBy = updated.acknowledgedBy ?? actor;
        } else if (toStatus === 'mitigated') {
          updated.acknowledgedAt = updated.acknowledgedAt ?? now;
          updated.acknowledgedBy = updated.acknowledgedBy ?? actor;
          updated.mitigatedAt = now;
          updated.mitigatedBy = actor;
        } else if (toStatus === 'resolved') {
          updated.acknowledgedAt = updated.acknowledgedAt ?? now;
          updated.acknowledgedBy = updated.acknowledgedBy ?? actor;
          updated.resolvedAt = now;
          updated.resolvedBy = actor;
        } else if (toStatus === 'open') {
          updated.resolvedAt = null;
          updated.resolvedBy = null;
        }
        nextTimeline.unshift({
          id: localId('tl'),
          at: now,
          actor,
          action: 'status_changed',
          fromStatus,
          toStatus,
          note: patch.note?.trim() || undefined,
        });
      } else if (patch.note?.trim()) {
        nextTimeline.unshift({
          id: localId('tl'),
          at: now,
          actor,
          action: 'note_added',
          note: patch.note.trim(),
        });
      }

      if (patch.severity && patch.severity !== current.severity) {
        nextTimeline.unshift({
          id: localId('tl'),
          at: now,
          actor,
          action: 'severity_changed',
          fromSeverity: current.severity as IncidentSeverity,
          toSeverity: patch.severity,
        });
        updated.severity = patch.severity;
      }

      if (patch.assignee !== undefined) {
        updated.assignee = patch.assignee ? patch.assignee.trim() : null;
      }
      if (patch.resolutionNotes !== undefined) {
        updated.resolutionNotes = patch.resolutionNotes ? patch.resolutionNotes.trim() : null;
      }

      updated.timeline = nextTimeline;
      existing[idx] = updated;
      writeLocalIncidents(existing);
      return { incident: updated, source: 'local' };
    }
  },

  async remove(id: string): Promise<void> {
    try {
      await apiClient.delete(`/api/admin/incidents/${encodeURIComponent(id)}`);
    } catch (err) {
      if (!isFallbackEligibleError(err)) throw err;
      const filtered = readLocalIncidents().filter((i) => i.id !== id);
      writeLocalIncidents(filtered);
    }
  },
};
