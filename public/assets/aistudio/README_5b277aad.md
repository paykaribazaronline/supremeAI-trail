# SupremeAI Control Tower — Admin Graph Console

A Next.js (App Router) + PostgreSQL/Drizzle admin console for the SupremeAI federation. It turns the
live MCP Control Tower and the federated repositories into a **clickable, actionable service graph**.

## What is real

- **Live MCP data.** `POST /api/graph/sync` performs a streamable-HTTP MCP handshake against
  `https://supremeai-mcp-tower-live.onrender.com/mcp` (`initialize` → `resources/read`), plus the
  tower's public `/health` sweep. The 12 provider statuses/latencies you see come from that sweep.
- **Capability manifest.** `control-tower://server/manifest` is ingested into the `capabilities` table
  with real `riskLevel`, `requiredScope`, `access` and `approvalRequired` values.
- **Protected resources stay protected.** `control-tower://system/dependencies` and
  `control-tower://clients/registry` require admin authentication. They are shown as locked until an
  owner bearer token is verified server-side. Denials returned inside a successful JSON-RPC envelope
  are detected and never presented as data.
- **Tool calls are never faked.** `POST /api/capabilities/:id {action:"invoke"}` really calls
  `tools/call`; MCP `isError`/`error -32602` responses surface as refusals with the tower's message.
- **Every operator action is persisted.** Probes, incident transitions, capability enable/disable and
  tool invocations append to the `events` audit stream and are visible in the graph and audit view.

## Interaction model

| Action | Where | Effect |
| --- | --- | --- |
| Click node | Graph | Inspector: telemetry, latency history, dependency path, metadata |
| Click edge | Graph | Relation/protocol/criticality/provenance + jump to either endpoint |
| Drag node / wheel / drag canvas | Graph | Rearrange, zoom, pan; "Center node" re-focuses |
| Filters / search / issues-only | Graph toolbar | Dim non-matching nodes; `/` focuses search |
| Probe live | Inspector | Re-reads the tower sweep for that provider, writes a sample + audit event |
| Open incident / Acknowledge / Mitigate / Resolve | Inspector & Incidents | Writes incidents and audit events |
| Invoke / Disable capability | Inspector & Capabilities | Real `tools/call`; R3/approval-gated calls require confirmation |
| Unlock protected resources | Federation / locked badge | Verifies token with the tower, merges live dependency edges (in memory only) |
| Sync live sweep | Header / sidebar | Overlays the tower's provider health and manifest |
| Live tail | Header | Refreshes the snapshot + selected inspector every 90s |

## Data model (`src/db/schema.ts`)

`services` (graph nodes), `dependencies` (edges with `provenance`: modelled/live), `capabilities`,
`incidents`, `events` (audit), `health_samples` (latency history), `sync_runs` (sweep history).

## Environment

- `DATABASE_URL` — PostgreSQL connection (required).
- `SUPREMEAI_MCP_TOWER_URL` — optional override of the tower endpoint.
- `SUPREMEAI_MCP_TOKEN` / `MCP_TOWER_TOKEN` — optional admin token for protected MCP resources.
  Tokens are held in process memory only and never written to Postgres or shipped to the browser.

## Validation

```bash
npx next typegen
npm exec tsc -- --noEmit
npm run build
```

Schema: `npx drizzle-kit push`. Health: `GET /api/health`.
