// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { getEdgeIncidentSummary, handleAdminIncidentsRoute } from './adminIncidents';
import type { AdminAuditContext } from './adminAudit';

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const ENV = {
  SUPABASE_URL: 'https://sb.test',
  SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
};

describe('handleAdminIncidentsRoute (Cloudflare Edge + Supabase)', () => {
  it('returns null when Supabase is not configured', async () => {
    const audit: AdminAuditContext = { actor: 'admin@supremeai.dev' };
    const req = new Request('https://app.test/api/admin/incidents');
    const res = await handleAdminIncidentsRoute('/api/admin/incidents', req, {}, audit);
    expect(res).toBeNull();
  });

  it('lists incidents from Supabase admin_incidents with lifecycle summary', async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      expect(url).toContain('https://sb.test/rest/v1/admin_incidents');
      return jsonRes([
        {
          id: 'inc_1',
          title: 'Gateway 502 spike',
          description: 'Upstream timeout',
          status: 'open',
          severity: 'critical',
          service: 'render-api',
          created_at: '2026-11-29T00:00:00Z',
          updated_at: '2026-11-29T00:05:00Z',
          timeline: [],
        },
        {
          id: 'inc_2',
          title: 'Cache warm lag',
          description: '',
          status: 'resolved',
          severity: 'low',
          service: 'eco-redis',
          created_at: '2026-11-28T00:00:00Z',
          updated_at: '2026-11-28T01:00:00Z',
          timeline: [],
        },
      ]);
    });

    const audit: AdminAuditContext = { actor: 'admin@supremeai.dev' };
    const req = new Request('https://app.test/api/admin/incidents');
    const res = await handleAdminIncidentsRoute(
      '/api/admin/incidents',
      req,
      ENV,
      audit,
      fetchImpl as unknown as typeof fetch
    );
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as {
      storage: string;
      incidents: Array<{ id: string }>;
      summary: { total: number; open: number; resolved: number; criticalOpen: number };
    };
    expect(body.storage).toBe('supabase');
    expect(body.incidents).toHaveLength(2);
    expect(body.summary).toMatchObject({
      total: 2,
      open: 1,
      resolved: 1,
      criticalOpen: 1,
    });
  });

  it('creates, updates, and deletes an incident in Supabase with audit trail details', async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const sent = JSON.parse(String(init.body)) as Record<string, unknown>;
        return jsonRes([{ ...sent }], 201);
      }
      if (init?.method === 'PATCH') {
        const sent = JSON.parse(String(init.body)) as Record<string, unknown>;
        return jsonRes([{ ...sent }], 200);
      }
      if (init?.method === 'DELETE') {
        return jsonRes([{ id: 'inc_abc', title: 'Test' }], 200);
      }
      // GET single before PATCH
      expect(url).toContain('id=eq.inc_abc');
      return jsonRes([
        {
          id: 'inc_abc',
          title: 'Redis spike',
          description: '',
          status: 'open',
          severity: 'high',
          service: 'eco-redis',
          created_at: '2026-11-29T00:00:00Z',
          updated_at: '2026-11-29T00:00:00Z',
          timeline: [],
        },
      ]);
    });

    const audit: AdminAuditContext = { actor: 'ops@supremeai.dev' };

    const createReq = new Request('https://app.test/api/admin/incidents', {
      method: 'POST',
      body: JSON.stringify({ title: 'Redis spike', severity: 'high', service: 'eco-redis' }),
    });
    const createRes = await handleAdminIncidentsRoute(
      '/api/admin/incidents',
      createReq,
      ENV,
      audit,
      fetchImpl as unknown as typeof fetch
    );
    expect(createRes?.status).toBe(201);
    expect(audit.details).toContain('Created incident');

    const patchReq = new Request('https://app.test/api/admin/incidents/inc_abc', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'acknowledged', note: 'Investigating' }),
    });
    const patchRes = await handleAdminIncidentsRoute(
      '/api/admin/incidents/inc_abc',
      patchReq,
      ENV,
      audit,
      fetchImpl as unknown as typeof fetch
    );
    expect(patchRes?.status).toBe(200);
    const patchJson = (await patchRes!.json()) as { incident: { status: string } };
    expect(patchJson.incident.status).toBe('acknowledged');
    expect(audit.details).toContain('status=acknowledged');

    const delReq = new Request('https://app.test/api/admin/incidents/inc_abc', {
      method: 'DELETE',
    });
    const delRes = await handleAdminIncidentsRoute(
      '/api/admin/incidents/inc_abc',
      delReq,
      ENV,
      audit,
      fetchImpl as unknown as typeof fetch
    );
    expect(delRes?.status).toBe(200);
    expect(audit.details).toContain('Deleted incident inc_abc');
  });

  it('rejects malformed incident IDs before querying Supabase', async () => {
    const fetchImpl = vi.fn();
    const audit: AdminAuditContext = { actor: 'ops@supremeai.dev' };
    const req = new Request('https://app.test/api/admin/incidents/bad%20id!', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'resolved' }),
    });
    const res = await handleAdminIncidentsRoute(
      '/api/admin/incidents/bad%20id!',
      req,
      ENV,
      audit,
      fetchImpl as unknown as typeof fetch
    );
    expect(res?.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('computes edge incident summary safely when unconfigured', async () => {
    const summaryRes = await getEdgeIncidentSummary({});
    expect(summaryRes.storage).toBe('unconfigured');
    expect(summaryRes.summary.total).toBe(0);
  });
});
