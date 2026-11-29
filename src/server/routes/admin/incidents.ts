import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import type {
  AdminIncident,
  IncidentSeverity,
  IncidentStatus,
  IncidentTimelineEntry,
} from '../../../types/incidents';

export interface AdminIncidentsContext {
  resolveAuditActor: (req?: Request, explicitActor?: unknown) => string;
  recordAudit: (
    actor: string,
    action: string,
    resource: string,
    details: string,
    req?: Request
  ) => unknown;
}

const VALID_STATUSES = new Set<IncidentStatus>(['open', 'acknowledged', 'mitigated', 'resolved']);
const VALID_SEVERITIES = new Set<IncidentSeverity>(['critical', 'high', 'medium', 'low']);

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

export function createIncidentStore() {
  const incidents: AdminIncident[] = [];

  const list = (): AdminIncident[] =>
    [...incidents].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  const create = (
    input: {
      title: string;
      description?: string;
      severity: IncidentSeverity;
      service?: string;
      assignee?: string | null;
      sourceAlertId?: string | null;
    },
    actor: string
  ): AdminIncident => {
    const now = new Date().toISOString();
    const entry: IncidentTimelineEntry = {
      id: makeId('tl'),
      at: now,
      actor,
      action: 'created',
      toStatus: 'open',
      note: input.description || undefined,
    };
    const incident: AdminIncident = {
      id: makeId('inc'),
      title: input.title,
      description: input.description || '',
      status: 'open',
      severity: input.severity,
      service: input.service || 'platform',
      assignee: input.assignee || null,
      sourceAlertId: input.sourceAlertId || null,
      createdAt: now,
      updatedAt: now,
      acknowledgedAt: null,
      acknowledgedBy: null,
      mitigatedAt: null,
      mitigatedBy: null,
      resolvedAt: null,
      resolvedBy: null,
      resolutionNotes: null,
      timeline: [entry],
    };
    incidents.unshift(incident);
    return incident;
  };

  const update = (
    id: string,
    patch: {
      status?: IncidentStatus;
      severity?: IncidentSeverity;
      assignee?: string | null;
      resolutionNotes?: string | null;
      note?: string;
    },
    actor: string
  ): AdminIncident | null => {
    const idx = incidents.findIndex((i) => i.id === id);
    if (idx === -1) return null;

    const current = incidents[idx];
    const now = new Date().toISOString();
    const nextTimeline = [...current.timeline];
    let updated: AdminIncident = { ...current, updatedAt: now };

    if (patch.status && patch.status !== current.status) {
      const fromStatus = current.status;
      const toStatus = patch.status;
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
        id: makeId('tl'),
        at: now,
        actor,
        action: 'status_changed',
        fromStatus,
        toStatus,
        note: patch.note?.trim() || undefined,
      });
    } else if (patch.note && patch.note.trim()) {
      nextTimeline.unshift({
        id: makeId('tl'),
        at: now,
        actor,
        action: 'note_added',
        note: patch.note.trim(),
      });
    }

    if (patch.severity && patch.severity !== current.severity) {
      nextTimeline.unshift({
        id: makeId('tl'),
        at: now,
        actor,
        action: 'severity_changed',
        fromSeverity: current.severity,
        toSeverity: patch.severity,
      });
      updated.severity = patch.severity;
    }

    if (patch.assignee !== undefined) {
      updated.assignee = patch.assignee ? String(patch.assignee).trim().slice(0, 120) : null;
    }

    if (patch.resolutionNotes !== undefined) {
      updated.resolutionNotes = patch.resolutionNotes
        ? String(patch.resolutionNotes).trim().slice(0, 2000)
        : null;
    }

    updated = { ...updated, timeline: nextTimeline };
    incidents[idx] = updated;
    return updated;
  };

  const remove = (id: string): AdminIncident | null => {
    const idx = incidents.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    const [removed] = incidents.splice(idx, 1);
    return removed;
  };

  return { list, create, update, remove };
}

export function registerAdminIncidentRoutes(app: Express, ctx: AdminIncidentsContext): void {
  const store = createIncidentStore();

  app.get('/api/admin/incidents', (_req: Request, res: Response) => {
    const list = store.list();
    res.json({
      success: true,
      incidents: list,
      summary: {
        total: list.length,
        open: list.filter((i) => i.status === 'open').length,
        acknowledged: list.filter((i) => i.status === 'acknowledged').length,
        mitigated: list.filter((i) => i.status === 'mitigated').length,
        resolved: list.filter((i) => i.status === 'resolved').length,
      },
    });
  });

  app.post('/api/admin/incidents', (req: Request, res: Response) => {
    const body = (req.body as Record<string, unknown>) || {};
    const title = String(body.title || '').trim().slice(0, 200);
    if (!title) {
      res.status(400).json({ success: false, error: 'Incident title is required.' });
      return;
    }
    const rawSeverity = String(body.severity || 'high').toLowerCase() as IncidentSeverity;
    if (!VALID_SEVERITIES.has(rawSeverity)) {
      res.status(400).json({
        success: false,
        error: 'Severity must be one of: critical, high, medium, low.',
      });
      return;
    }
    const description = String(body.description || '').trim().slice(0, 2000);
    const service = String(body.service || 'platform').trim().slice(0, 80) || 'platform';
    const assignee = body.assignee ? String(body.assignee).trim().slice(0, 120) : null;
    const sourceAlertId = body.sourceAlertId ? String(body.sourceAlertId).trim().slice(0, 120) : null;

    const actor = ctx.resolveAuditActor(req, body.actor);
    const incident = store.create(
      { title, description, severity: rawSeverity, service, assignee, sourceAlertId },
      actor
    );
    ctx.recordAudit(
      actor,
      'INCIDENT_CREATED',
      `Incident: ${incident.id}`,
      `[${incident.severity.toUpperCase()}] ${incident.title} (${incident.service})`,
      req
    );
    res.status(201).json({ success: true, incident });
  });

  app.patch('/api/admin/incidents/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ success: false, error: 'Incident ID is required.' });
      return;
    }
    const body = (req.body as Record<string, unknown>) || {};

    let status: IncidentStatus | undefined;
    if (body.status !== undefined) {
      const candidate = String(body.status).toLowerCase() as IncidentStatus;
      if (!VALID_STATUSES.has(candidate)) {
        res.status(400).json({
          success: false,
          error: 'Status must be one of: open, acknowledged, mitigated, resolved.',
        });
        return;
      }
      status = candidate;
    }

    let severity: IncidentSeverity | undefined;
    if (body.severity !== undefined) {
      const candidate = String(body.severity).toLowerCase() as IncidentSeverity;
      if (!VALID_SEVERITIES.has(candidate)) {
        res.status(400).json({
          success: false,
          error: 'Severity must be one of: critical, high, medium, low.',
        });
        return;
      }
      severity = candidate;
    }

    const actor = ctx.resolveAuditActor(req, body.actor);
    const updated = store.update(
      id,
      {
        status,
        severity,
        assignee:
          body.assignee !== undefined
            ? body.assignee === null
              ? null
              : String(body.assignee)
            : undefined,
        resolutionNotes:
          body.resolutionNotes !== undefined
            ? body.resolutionNotes === null
              ? null
              : String(body.resolutionNotes)
            : undefined,
        note: typeof body.note === 'string' ? body.note.slice(0, 1000) : undefined,
      },
      actor
    );

    if (!updated) {
      res.status(404).json({ success: false, error: 'Incident not found.' });
      return;
    }

    ctx.recordAudit(
      actor,
      'INCIDENT_UPDATED',
      `Incident: ${updated.id}`,
      `status=${updated.status}, severity=${updated.severity}`,
      req
    );
    res.json({ success: true, incident: updated });
  });

  app.delete('/api/admin/incidents/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const removed = store.remove(id);
    if (!removed) {
      res.status(404).json({ success: false, error: 'Incident not found.' });
      return;
    }
    const actor = ctx.resolveAuditActor(req);
    ctx.recordAudit(
      actor,
      'INCIDENT_DELETED',
      `Incident: ${removed.id}`,
      `Deleted incident "${removed.title}"`,
      req
    );
    res.json({ success: true });
  });
}
