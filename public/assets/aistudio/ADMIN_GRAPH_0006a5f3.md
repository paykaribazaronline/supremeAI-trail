# SupremeAI Admin Infrastructure Graph

A fullstack Next.js admin console over a **real** infrastructure graph for SupremeAI Studio,
sourced from the live MCP Control Tower and the two public repositories.

## Live data sources

| Source | Used for |
| --- | --- |
| `https://supremeai-mcp-tower-live.onrender.com/mcp` → `status` tool | 14 tower services, 12 provider health records, latency, consecutive failures, provider payloads, slots, autonomy mode, dependency map |
| `…/health` | aggregate tower status, provider healthy/degraded counts, sweep completions, staleness |
| `control-tower://server/manifest` | tower identity/version and declared capabilities |
| `https://supremeai-api-ulw0.onrender.com/health` | SupremeAI API health + latency |
| `https://supremeai-studio.pages.dev` | web studio reachability |
| `Supremeai-bd/supremeai` + `supremeai-public` | node metadata (repo, branch, stack, open work orders) |

`control-tower://system/dependencies` and `control-tower://clients/registry` require admin
authentication; those responses are protected and this console does not bypass them. The
dependency map used by the graph comes from the public `status` payload.

## Graph model

- **Nodes (30):** clients, Cloudflare edge, the 7 Render services, MCP control tower, Supabase
  Postgres/Auth/Primary, Upstash Redis chain, Qdrant, Infisical, Stripe, Telegram, Kaggle,
  Firecrawl, GitHub monorepo/frontend repos and CI.
- **Edges (48):** control, runtime, data, deploy, auth, secret and notify dependencies.
- **Status:** healthy / degraded / critical / offline / maintenance / unknown, with alert mutes,
  maintenance flags, incident counts and probe history per node.
- **Truthfulness:** a node without telemetry (the desktop client) is shown as *no telemetry*,
  never as healthy. Duplicate derived incidents are suppressed.

## Interactions

- Click any node → inspector drawer: live facts, upstream/downstream connections, blast radius,
  latency history, probes, incidents, per-node audit trail.
- **Real executed actions:** live probe (re-reads tower + endpoints), mute/unmute alerts,
  enter/exit maintenance, file incident, operator note, acknowledge/escalate/resolve incident.
- **Approval-gated requests:** restart and credential rotation are written to the audit trail as
  `queued` and are never executed by the console.
- Every mutation is appended to `audit_events` with actor, reason, risk and result.

## API

| Route | Description |
| --- | --- |
| `GET /api/tower/graph` | nodes, edges, incidents, audit, stats, sync status |
| `POST /api/tower/sync` | live MCP sync (+ optional `nodeId` scope); seeds probe history |
| `GET /api/tower/nodes/[id]` | node detail, neighbours, blast radius, probes, audit, action catalog |
| `POST /api/tower/actions` | audited action executor (reason required for elevated risk) |
| `GET /api/health` | database healthcheck |

## Persistence

Drizzle ORM on PostgreSQL: `graph_nodes`, `graph_edges`, `probes`, `incidents`, `audit_events`,
`sync_runs`. Apply with `npx drizzle-kit push`; baseline topology seeds itself on first read, then
`POST /api/tower/sync` refreshes every value from the live tower.
