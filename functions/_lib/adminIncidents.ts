import { jsonEdgeResponse } from './edgeHelpers';
import { resolveSupabaseAdmin } from './adminRealData';
import type { AdminAuditContext } from './adminAudit';
import {
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  adminIncidentToRow,
  applyIncidentPatch,
  buildNewIncident,
  rowToAdminIncident,
  summarizeIncidents,
  summarizeIncidentsByService,
  type IncidentServiceCount,
  type IncidentSummary,
} from '../../src/shared/incidentLifecycle';
import type { IncidentSeverity, IncidentStatus } from '../../src/types/incidents';

type Env = Record<string, string | undefined> | undefined;

const SAFE_INCIDENT_ID_RE = /^[A-Za-z0-9_-]{3,80}$/;

function makeEdgeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

async function sbRest(
  cfg: { url: string; key: string },
  path: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    return await fetchImpl(`${cfg.url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
      signal: controller.signal,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getEdgeIncidentSummary(
  env: Env,
  fetchImpl: typeof fetch = fetch
): Promise<{
  summary: IncidentSummary;
  byService: Record<string, IncidentServiceCount>;
  storage: 'supabase' | 'unconfigured';
}> {
  const cfg = resolveSupabaseAdmin(env);
  if (!cfg) {
    return { summary: summarizeIncidents([]), byService: {}, storage: 'unconfigured' };
  }
  const res = await sbRest(
    cfg,
    'admin_incidents?select=id,status,severity,title,description,service,assignee,source_alert_id,created_at,updated_at,timeline&order=updated_at.desc&limit=200',
    {},
    fetchImpl
  );
  if (!res?.ok) {
    return { summary: summarizeIncidents([]), byService: {}, storage: 'unconfigured' };
  }
  const rows = (await res.json().catch(() => [])) as Record<string, unknown>[];
  const list = Array.isArray(rows) ? rows.map(rowToAdminIncident) : [];
  return {
    summary: summarizeIncidents(list),
    byService: summarizeIncidentsByService(list),
    storage: 'supabase',
  };
}

/**
 * Handles /api/admin/incidents* on Cloudflare Edge when Supabase `admin_incidents`
 * is reachable. Returns `null` when Supabase isn't configured or table isn't provisioned
 * so upstream Express (or edge fallback) handles the request transparently.
 */
export async function handleAdminIncidentsRoute(
  path: string,
  request: Request,
  env: Env,
  audit: AdminAuditContext,
  fetchImpl: typeof fetch = fetch
): Promise<Response | null> {
  if (path !== '/api/admin/incidents' && !path.startsWith('/api/admin/incidents/')) {
    return null;
  }

  const cfg = resolveSupabaseAdmin(env);
  if (!cfg) return null;

  const reply = (data: unknown, status = 200) =>
    jsonEdgeResponse(data, status, request, undefined, env);
  const method = request.method.toUpperCase();

  if (path === '/api/admin/incidents' && method === 'GET') {
    const res = await sbRest(
      cfg,
      'admin_incidents?select=*&order=updated_at.desc&limit=200',
      {},
      fetchImpl
    );
    if (!res?.ok) return null;
    const rows = (await res.json().catch(() => [])) as Record<string, unknown>[];
    const incidents = Array.isArray(rows) ? rows.map(rowToAdminIncident) : [];
    return reply({
      success: true,
      storage: 'supabase',
      incidents,
      summary: summarizeIncidents(incidents),
    });
  }

  if (path === '/api/admin/incidents' && method === 'POST') {
    const body = (await request.clone().json().catch(() => ({}))) as Record<string, unknown>;
    const title = String(body.title || '').trim().slice(0, 200);
    if (!title) return reply({ success: false, error: 'Incident title is required.' }, 400);

    const severity = String(body.severity || 'high').toLowerCase() as IncidentSeverity;
    if (!INCIDENT_SEVERITIES.has(severity)) {
      return reply(
        { success: false, error: 'Severity must be one of: critical, high, medium, low.' },
        400
      );
    }

    const candidate = buildNewIncident(
      makeEdgeId('inc'),
      makeEdgeId('tl'),
      {
        title,
        description: String(body.description || ''),
        severity,
        service: String(body.service || 'platform'),
        assignee: body.assignee ? String(body.assignee) : null,
        sourceAlertId: body.sourceAlertId ? String(body.sourceAlertId) : null,
      },
      audit.actor || 'admin'
    );

    const res = await sbRest(
      cfg,
      'admin_incidents',
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(adminIncidentToRow(candidate)),
      },
      fetchImpl
    );
    if (!res?.ok) return null;
    const rows = (await res.json().catch(() => [candidate])) as Record<string, unknown>[];
    const incident = Array.isArray(rows) && rows[0] ? rowToAdminIncident(rows[0]) : candidate;
    audit.details = `Created incident ${incident.id} (${incident.severity}) [${incident.service}]`;
    return reply({ success: true, storage: 'supabase', incident }, 201);
  }

  const id = decodeURIComponent(path.slice('/api/admin/incidents/'.length)).trim();
  if (!id || !SAFE_INCIDENT_ID_RE.test(id)) {
    return reply({ success: false, error: 'Valid Incident ID is required.' }, 400);
  }

  if (method === 'PATCH') {
    const body = (await request.clone().json().catch(() => ({}))) as Record<string, unknown>;
    let status: IncidentStatus | undefined;
    if (body.status !== undefined) {
      const candidate = String(body.status).toLowerCase() as IncidentStatus;
      if (!INCIDENT_STATUSES.has(candidate)) {
        return reply(
          {
            success: false,
            error: 'Status must be one of: open, acknowledged, mitigated, resolved.',
          },
          400
        );
      }
      status = candidate;
    }

    let severity: IncidentSeverity | undefined;
    if (body.severity !== undefined) {
      const candidate = String(body.severity).toLowerCase() as IncidentSeverity;
      if (!INCIDENT_SEVERITIES.has(candidate)) {
        return reply(
          { success: false, error: 'Severity must be one of: critical, high, medium, low.' },
          400
        );
      }
      severity = candidate;
    }

    const existingRes = await sbRest(
      cfg,
      `admin_incidents?id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
      {},
      fetchImpl
    );
    if (!existingRes?.ok) return null;
    const rows = (await existingRes.json().catch(() => [])) as Record<string, unknown>[];
    if (!Array.isArray(rows) || rows.length === 0) {
      return reply({ success: false, error: 'Incident not found.' }, 404);
    }

    const updated = applyIncidentPatch(
      rowToAdminIncident(rows[0]),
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
      audit.actor || 'admin',
      () => makeEdgeId('tl')
    );

    const saveRes = await sbRest(
      cfg,
      `admin_incidents?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(adminIncidentToRow(updated)),
      },
      fetchImpl
    );
    if (!saveRes?.ok) return null;
    audit.details = `Updated incident ${updated.id}: status=${updated.status}, severity=${updated.severity}`;
    return reply({ success: true, storage: 'supabase', incident: updated });
  }

  if (method === 'DELETE') {
    const delRes = await sbRest(
      cfg,
      `admin_incidents?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: { Prefer: 'return=representation' },
      },
      fetchImpl
    );
    if (!delRes?.ok) return null;
    const rows = (await delRes.json().catch(() => [])) as Record<string, unknown>[];
    if (!Array.isArray(rows) || rows.length === 0) {
      return reply({ success: false, error: 'Incident not found.' }, 404);
    }
    audit.details = `Deleted incident ${id}`;
    return reply({ success: true, storage: 'supabase' });
  }

  return null;
}
