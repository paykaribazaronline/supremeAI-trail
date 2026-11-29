"use client";

import { useState } from "react";
import type { CapabilityView, GraphIncident, NodeDetail } from "@/lib/graph-types";
import {
  INCIDENT_STATUS_STYLE,
  LatencySparkline,
  Metric,
  RiskPill,
  SEVERITY_STYLE,
  StatusPill,
  clockTime,
  timeAgo,
} from "@/components/control-tower/ui";

type Props = {
  detail: NodeDetail | null;
  loading: boolean;
  onClose: () => void;
  onSelectNode: (id: string) => void;
  busy: string | null;
  onProbe: (id: string) => Promise<void>;
  onAckIncidents: (id: string) => Promise<void>;
  onCreateIncident: (input: { serviceId: string; title: string; severity: string; summary: string }) => Promise<void>;
  onUpdateIncident: (incidentId: number, status: string) => Promise<void>;
  onCapabilityAction: (capability: CapabilityView, action: "invoke" | "enable" | "disable") => Promise<void>;
  onUnlock: () => void;
};

type Tab = "overview" | "capabilities" | "incidents" | "activity";

export default function NodeInspector({
  detail,
  loading,
  onClose,
  onSelectNode,
  busy,
  onProbe,
  onAckIncidents,
  onCreateIncident,
  onUpdateIncident,
  onCapabilityAction,
  onUnlock,
}: Props) {
  const [tab, setTab] = useState<Tab>("overview");
  const [incidentFormOpen, setIncidentFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState("sev3");
  const [summary, setSummary] = useState("");
  const [openCapability, setOpenCapability] = useState<number | null>(null);

  if (!detail) {
    return (
      <aside className="flex h-full min-h-[540px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#0a1019] p-6 text-center">
        <div className="grid h-14 w-14 place-items-center rounded-2xl border border-sky-400/20 bg-sky-400/10 text-2xl">◎</div>
        <p className="mt-4 text-sm font-medium text-slate-200">Select a node to open the inspector</p>
        <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-slate-500">
          {loading
            ? "Loading live node detail from PostgreSQL…"
            : "Every node is clickable: inspect telemetry, walk its dependency path, run MCP tools, and open or resolve incidents."}
        </p>
      </aside>
    );
  }

  const { node } = detail;
  const openIncidents = detail.incidents.filter((i) => i.status !== "resolved");
  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: "overview", label: "Overview" },
    { id: "capabilities", label: "MCP", count: detail.capabilities.length },
    { id: "incidents", label: "Incidents", count: openIncidents.length },
    { id: "activity", label: "Activity", count: detail.events.length },
  ];

  return (
    <aside className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0a1019]">
      <div className="border-b border-white/10 bg-gradient-to-br from-white/[0.06] to-transparent p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-sky-300/80">
              {node.kind} · {node.tier} · {node.id}
            </p>
            <h2 className="mt-1 truncate text-base font-semibold text-white">{node.name}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <StatusPill status={node.status} />
              <RiskPill risk={node.riskLevel} />
              {node.incidentCount > 0 ? (
                <span className="rounded-full border border-rose-400/30 bg-rose-400/10 px-2 py-0.5 font-mono text-[10px] text-rose-300">
                  {node.incidentCount} open
                </span>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs text-slate-400 transition hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void onProbe(node.id)}
            disabled={busy === "probe"}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-400/15 px-2.5 py-2 text-xs font-medium text-sky-200 transition hover:bg-sky-400/25 disabled:opacity-50"
          >
            {busy === "probe" ? "Probing tower…" : "⌁ Probe live"}
          </button>
          <button
            type="button"
            onClick={() => setIncidentFormOpen((open) => !open)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-400/20"
          >
            ⚠ Open incident
          </button>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {openIncidents.length > 0 ? (
            <button
              type="button"
              onClick={() => void onAckIncidents(node.id)}
              disabled={busy === "ack"}
              className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-300 transition hover:text-white disabled:opacity-50"
            >
              {busy === "ack" ? "Acknowledging…" : `Acknowledge ${openIncidents.length}`}
            </button>
          ) : null}
          {node.runbookUrl ? (
            <a
              href={node.runbookUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-300 transition hover:text-white"
            >
              Runbook ↗
            </a>
          ) : null}
          {node.protectedCapabilityCount > 0 ? (
            <button
              type="button"
              onClick={onUnlock}
              className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-200 transition hover:bg-amber-400/20"
            >
              🔒 {node.protectedCapabilityCount} protected
            </button>
          ) : null}
        </div>

        {incidentFormOpen ? (
          <form
            className="mt-3 space-y-2 rounded-xl border border-white/10 bg-black/30 p-3"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!title.trim()) return;
              await onCreateIncident({ serviceId: node.id, title: title.trim(), severity, summary: summary.trim() });
              setTitle("");
              setSummary("");
              setIncidentFormOpen(false);
            }}
          >
            <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-400">Operator incident</p>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Short incident title"
              className="w-full rounded-lg border border-white/10 bg-[#070b13] px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-400/50"
            />
            <select
              value={severity}
              onChange={(event) => setSeverity(event.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#070b13] px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-400/50"
            >
              <option value="sev1">SEV1 — total impact</option>
              <option value="sev2">SEV2 — major impact</option>
              <option value="sev3">SEV3 — limited impact</option>
              <option value="sev4">SEV4 — monitoring</option>
            </select>
            <textarea
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              rows={2}
              placeholder="What did you observe?"
              className="w-full resize-none rounded-lg border border-white/10 bg-[#070b13] px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-400/50"
            />
            <button
              type="submit"
              disabled={busy === "create-incident" || !title.trim()}
              className="w-full rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/30 disabled:opacity-50"
            >
              {busy === "create-incident" ? "Opening…" : "Open & assign to me"}
            </button>
          </form>
        ) : null}
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-white/10 px-2 py-1.5">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
              tab === item.id ? "bg-sky-400/15 text-sky-200" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {item.label}
            {typeof item.count === "number" && item.count > 0 ? (
              <span className="ml-1 font-mono text-[9px] text-slate-500">{item.count}</span>
            ) : null}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {loading ? <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-sky-300">refreshing…</p> : null}

        {tab === "overview" ? (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-slate-400">{node.description}</p>

            <div className="grid grid-cols-2 gap-2">
              <Metric label="Latency" value={node.latencyMs !== null ? `${node.latencyMs} ms` : "—"} hint={node.lastCheckedAt ? `probe ${timeAgo(node.lastCheckedAt)}` : "never probed"} />
              <Metric label="Uptime" value={node.uptimePct !== null ? `${node.uptimePct.toFixed(2)}%` : "—"} hint="rolling 30d" />
              <Metric label="Owner" value={<span className="text-sm">{node.owner ?? "Unassigned"}</span>} hint={node.region ?? "region unknown"} />
              <Metric label="Blast radius" value={`${detail.neighbours.length} links`} hint={`${detail.neighbours.filter((n) => n.edge.criticality === "critical").length} critical`} />
            </div>

            <div className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Probe latency history</p>
                <span className="font-mono text-[9.5px] text-slate-500">{detail.samples.length} samples</span>
              </div>
              <LatencySparkline
                samples={detail.samples}
                color={node.status === "healthy" ? "#34d399" : node.status === "degraded" ? "#fbbf24" : "#fb7185"}
              />
            </div>

            <div>
              <p className="mb-2 font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Dependency path</p>
              <div className="space-y-1.5">
                {detail.neighbours.length === 0 ? (
                  <p className="text-xs text-slate-500">No modelled edges for this node.</p>
                ) : (
                  detail.neighbours.map(({ edge, node: neighbour, direction }) => (
                    <button
                      key={`${edge.id}-${neighbour.id}`}
                      type="button"
                      onClick={() => onSelectNode(neighbour.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-2.5 py-2 text-left transition hover:border-sky-400/30 hover:bg-sky-400/5"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[11.5px] text-slate-200">{neighbour.name}</span>
                        <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-slate-500">
                          {direction === "upstream" ? "↑ consumes from this" : "↓ provides to this"} · {edge.relation.replace(/_/g, " ")}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {edge.criticality === "critical" ? <RiskPill risk="R2" /> : null}
                        <StatusPill status={neighbour.status} />
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {node.tags.map((tag) => (
                <span key={tag} className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-400">
                  #{tag}
                </span>
              ))}
            </div>

            {Object.keys(node.metadata).length > 0 ? (
              <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3">
                <p className="mb-1.5 font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Node metadata</p>
                <dl className="space-y-1">
                  {Object.entries(node.metadata).map(([key, value]) => (
                    <div key={key} className="flex items-start justify-between gap-3 border-b border-white/5 pb-1 last:border-0">
                      <dt className="font-mono text-[10px] text-slate-500">{key}</dt>
                      <dd className="max-w-[62%] break-words text-right font-mono text-[10px] text-slate-300">
                        {typeof value === "string" ? value : JSON.stringify(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
          </div>
        ) : null}

        {tab === "capabilities" ? (
          <div className="space-y-2">
            {detail.capabilities.length === 0 ? (
              <p className="text-xs text-slate-500">This node exposes no MCP capabilities in the persisted manifest.</p>
            ) : (
              detail.capabilities.map((capability) => (
                <div key={capability.id} className="rounded-xl border border-white/5 bg-white/[0.02] p-2.5">
                  <button
                    type="button"
                    onClick={() => setOpenCapability((current) => (current === capability.id ? null : capability.id))}
                    className="flex w-full items-start justify-between gap-2 text-left"
                  >
                    <span className="min-w-0">
                      <span className="block break-all font-mono text-[10.5px] text-slate-200">{capability.name}</span>
                      <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-slate-500">
                        {capability.kind} · {capability.requiredScope ?? "no scope"} ·{" "}
                        <span
                          className={
                            capability.state === "available" ? "text-emerald-400" : capability.state === "locked" ? "text-amber-300" : "text-rose-300"
                          }
                        >
                          {capability.state}
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      <RiskPill risk={capability.riskLevel} />
                      {capability.approvalRequired ? <span title="Approval required">⚠</span> : null}
                    </span>
                  </button>

                  {openCapability === capability.id ? (
                    <div className="mt-2 space-y-2 border-t border-white/5 pt-2">
                      <div className="flex flex-wrap gap-1.5">
                        {capability.kind === "tool" ? (
                          <button
                            type="button"
                            onClick={() => void onCapabilityAction(capability, "invoke")}
                            disabled={busy === `cap-${capability.id}`}
                            className="rounded-lg border border-sky-400/40 bg-sky-400/15 px-2 py-1 text-[10.5px] text-sky-200 transition hover:bg-sky-400/25 disabled:opacity-50"
                          >
                            {busy === `cap-${capability.id}` ? "Calling tower…" : "Invoke tool"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={onUnlock}
                            className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[10.5px] text-amber-200 transition hover:bg-amber-400/20"
                          >
                            Unlock protected resource
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void onCapabilityAction(capability, capability.state === "disabled" ? "enable" : "disable")}
                          className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10.5px] text-slate-300 transition hover:text-white"
                        >
                          {capability.state === "disabled" ? "Enable" : "Disable"}
                        </button>
                      </div>
                      <p className="font-mono text-[9.5px] text-slate-500">
                        last invoked {timeAgo(capability.lastInvokedAt)} · approval {capability.approvalRequired ? "required" : "not required"}
                      </p>
                      {capability.lastResult ? (
                        <pre className="max-h-28 overflow-auto rounded-lg border border-white/5 bg-black/50 p-2 font-mono text-[9.5px] leading-relaxed text-slate-400">
                          {capability.lastResult}
                        </pre>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        ) : null}

        {tab === "incidents" ? (
          <div className="space-y-2">
            {detail.incidents.length === 0 ? (
              <p className="text-xs text-slate-500">No incidents recorded for this node.</p>
            ) : (
              detail.incidents.map((incident) => (
                <IncidentCard key={incident.id} incident={incident} busy={busy} onUpdate={onUpdateIncident} />
              ))
            )}
          </div>
        ) : null}

        {tab === "activity" ? (
          <ol className="relative space-y-3 border-l border-white/10 pl-3">
            {detail.events.length === 0 ? <p className="text-xs text-slate-500">No audit events for this node yet.</p> : null}
            {detail.events.map((event) => (
              <li key={event.id} className="relative">
                <span
                  className={`absolute -left-[17px] top-1 h-2 w-2 rounded-full ${
                    event.level === "success"
                      ? "bg-emerald-400"
                      : event.level === "warn"
                        ? "bg-amber-400"
                        : event.level === "critical"
                          ? "bg-rose-400"
                          : "bg-sky-400"
                  }`}
                />
                <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-slate-500">
                  {clockTime(event.createdAt)} · {event.actor}
                </p>
                <p className="text-[11.5px] font-medium text-slate-200">{event.action}</p>
                <p className="text-[11px] leading-relaxed text-slate-400">{event.detail}</p>
              </li>
            ))}
          </ol>
        ) : null}
      </div>
    </aside>
  );
}

function IncidentCard({
  incident,
  busy,
  onUpdate,
}: {
  incident: GraphIncident;
  busy: string | null;
  onUpdate: (id: number, status: string) => Promise<void>;
}) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase ${SEVERITY_STYLE[incident.severity] ?? SEVERITY_STYLE.sev3}`}>
          {incident.severity}
        </span>
        <span className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] uppercase ${INCIDENT_STATUS_STYLE[incident.status] ?? ""}`}>
          {incident.status}
        </span>
      </div>
      <p className="mt-2 text-[12px] font-medium leading-snug text-slate-200">{incident.title}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{incident.summary}</p>
      <p className="mt-1.5 font-mono text-[9.5px] text-slate-500">
        #{incident.id} · {incident.assignedTo} · updated {timeAgo(incident.updatedAt)}
      </p>
      {incident.status !== "resolved" ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {incident.status === "open" ? (
            <button
              type="button"
              onClick={() => void onUpdate(incident.id, "investigating")}
              disabled={busy === `incident-${incident.id}`}
              className="rounded border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[10.5px] text-amber-200 transition hover:bg-amber-400/20 disabled:opacity-50"
            >
              Acknowledge
            </button>
          ) : null}
          {incident.status !== "mitigated" ? (
            <button
              type="button"
              onClick={() => void onUpdate(incident.id, "mitigated")}
              disabled={busy === `incident-${incident.id}`}
              className="rounded border border-sky-400/30 bg-sky-400/10 px-2 py-1 text-[10.5px] text-sky-200 transition hover:bg-sky-400/20 disabled:opacity-50"
            >
              Mitigate
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void onUpdate(incident.id, "resolved")}
            disabled={busy === `incident-${incident.id}`}
            className="rounded border border-emerald-400/30 bg-emerald-400/10 px-2 py-1 text-[10.5px] text-emerald-200 transition hover:bg-emerald-400/20 disabled:opacity-50"
          >
            Resolve
          </button>
        </div>
      ) : null}
    </div>
  );
}
