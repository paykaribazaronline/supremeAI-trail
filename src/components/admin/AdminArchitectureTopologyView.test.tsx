// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AdminArchitectureTopologyView } from './AdminArchitectureTopologyView';
import { mapOverviewToMeshNodes, type OverviewMeshPayload } from './meshGraphLayout';

vi.mock('./VisualQueueConveyor', () => ({
  VisualQueueConveyor: () => <div data-testid="mock-queue-conveyor" />,
}));

vi.mock('./ProviderRadar', () => ({
  ProviderRadar: () => <div data-testid="mock-provider-radar" />,
}));

vi.mock('../../services/adminIncidentService', () => ({
  adminIncidentService: {
    list: vi.fn().mockResolvedValue({ incidents: [] }),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('mapOverviewToMeshNodes', () => {
  it('maps real service health, latency, SHAs, and incident counts from /admin-api/overview', () => {
    const overview: OverviewMeshPayload = {
      provenance: 'live-gateway',
      summary: { gatewayRpm: 120, avgLatencyMs: 65, totalUsers: 18 },
      incidents: { total: 3, open: 2, acknowledged: 1, mitigated: 0, resolved: 0, criticalOpen: 1 },
      incidentsByService: {
        'svc-api': { total: 2, open: 1, critical: 1 },
        'svc-worker': { total: 1, open: 1, critical: 0 },
      },
      services: [
        { id: 'render-mcp', name: 'MCP Control Tower', status: 'healthy', latencyMs: 42 },
        { id: 'render-api', name: 'Gateway API Shield', status: 'healthy', latencyMs: 55 },
        { id: 'render-core', name: 'Decision Core', status: 'healthy', latencyMs: 84 },
        { id: 'render-worker', name: 'Async Worker', status: 'healthy', latencyMs: 91 },
      ],
      connections: [
        { id: 'supabase', name: 'Supabase', status: 'connected', detail: 'Supabase Auth + DB OK' },
        { id: 'github', name: 'GitHub', status: 'connected', detail: 'Actions green' },
      ],
      deployments: [
        { id: 'github-core', provider: 'GitHub', service: 'supremeai', status: 'success', commit: 'f12a34b' },
        { id: 'github-public', provider: 'GitHub', service: 'supremeai-public', status: 'success', commit: '98bc76d' },
        { id: 'cloudflare-studio', provider: 'Cloudflare', service: 'studio', status: 'active', commit: '112233a' },
      ],
    };

    const nodes = mapOverviewToMeshNodes(overview, {}, {});
    const byId = new Map(nodes.map((n) => [n.id, n]));

    // Healthy live probes override static 'drift' defaults
    expect(byId.get('svc-primary')?.status).toBe('healthy');
    expect(byId.get('svc-primary')?.latencyMs).toBe(84);

    // Critical incident upgrades svc-api to offline and sets incident count metadata
    expect(byId.get('svc-api')?.status).toBe('offline');
    expect(byId.get('svc-api')?.latencyMs).toBe(55);
    expect(byId.get('svc-api')?.metadata.activeIncidents).toBe(2);
    expect(byId.get('svc-api')?.metadata.criticalIncidents).toBe(1);

    // Non-critical incident upgrades healthy worker to degraded
    expect(byId.get('svc-worker')?.status).toBe('degraded');
    expect(byId.get('svc-worker')?.metadata.activeIncidents).toBe(1);

    // Deployment SHAs & Tower global incident counts
    expect(byId.get('repo-core')?.sha).toBe('f12a34b');
    expect(byId.get('repo-public')?.sha).toBe('98bc76d');
    expect(byId.get('fe-studio')?.sha).toBe('112233a');
    expect(byId.get('tower-mcp')?.status).toBe('healthy');
    expect(byId.get('tower-mcp')?.latencyMs).toBe(42);
    expect(byId.get('tower-mcp')?.metadata.globalActiveIncidents).toBe(3);
  });
});

describe('AdminArchitectureTopologyView /admin-api/overview planetary visualizer', () => {
  it('fetches /admin-api/overview and renders live latency, SHAs, and incident badges on Planetary Mesh', async () => {
    const overviewResponse: OverviewMeshPayload = {
      provenance: 'edge+upstream',
      summary: { gatewayRpm: 88, avgLatencyMs: 49, totalUsers: 12 },
      incidents: { total: 2, open: 2, acknowledged: 0, mitigated: 0, resolved: 0, criticalOpen: 1 },
      incidentsByService: {
        'render-api': { total: 2, open: 2, critical: 1 },
      },
      services: [
        { id: 'render-mcp', name: 'MCP Control Tower', status: 'healthy', latencyMs: 42 },
        { id: 'render-api', name: 'Gateway API', status: 'healthy', latencyMs: 115 },
        { id: 'render-core', name: 'Decision Core', status: 'healthy', latencyMs: 76 },
      ],
      connections: [
        { id: 'supabase', name: 'Supabase', status: 'connected', detail: 'DB OK' },
      ],
      deployments: [
        { id: 'github-core', provider: 'GitHub', service: 'supremeai', status: 'success', commit: 'abc1234' },
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/admin-api/overview')) {
        return new Response(JSON.stringify(overviewResponse), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/health')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes('/api/mcp-tower/services')) {
        return new Response(JSON.stringify({ services: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(<AdminArchitectureTopologyView onNavigateTab={vi.fn()} />);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/admin-api/overview'),
        expect.any(Object)
      );
    });

    const svg = screen.getByTestId('planetary-mesh-svg');
    expect(svg).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByTestId('mesh-incident-badge-svc-api').textContent).toBe('2');
    });

    expect(screen.getByTestId('mesh-node-tower-mcp').textContent).toContain('42ms');
    expect(screen.getByTestId('mesh-node-tower-mcp').textContent).toContain('2 inc');
    expect(screen.getByTestId('mesh-node-repo-core').textContent).toContain('abc1234');

    // Clicking planetary node opens the diagnostic drawer with live mapped metadata
    fireEvent.click(screen.getByTestId('mesh-node-svc-api'));
    const drawer = screen.getByTestId('topology-diagnostic-drawer');
    expect(within(drawer).getByText('Gateway API Shield')).toBeTruthy();
    expect(
      within(drawer).getByText(/2 active incidents mapped from \/admin-api\/overview/)
    ).toBeTruthy();
  });
});
