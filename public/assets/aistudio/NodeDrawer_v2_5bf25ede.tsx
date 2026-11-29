"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  BellOff,
  Clock,
  ExternalLink,
  FileText,
  GitBranch,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  Siren,
  Wrench,
  X,
} from "lucide-react";
import type {
  ActionDef,
  GraphNodeDTO,
  IncidentDTO,
  NodeDetailPayload,
  NodeStatus,
} from "@/lib/tower/types";
import { ACTIONS, INCIDENT_ACTIONS, RISK_TONE } from "@/lib/tower/actions";
import {
  EDGE_TONE,
  EmptyState,
  IncidentRow,
  OutcomeChip,
  RISK_META,
  Sparkline,
  STATUS_META,
  StatusPill,
  ZONE_LABEL,
  ZONE_TONE,
  formatUtc,
  latencyLabel,
  timeAgo,
} from "./ui";

export interface ActionRequest {
  actionId: string;
  nodeId?: string;
  incidentId?: string;
  reason?: string;
  value?: string;
}

export interface ActionResultLite {
  ok: boolean;
  outcome: string;
  message: string;
}

const TABS = ["overview", "connections", "telemetry", "incidents", "activity"] as const;
type Tab = (typeof TABS)[number];

const iconForAction: Record<string, typeof Play> = {
  probe: RefreshCw,
  mute: BellOff,
  unmute: BellOff,
  create_incident: Siren,
  maintenance_on: Wrench,
  maintenance_off: Wrench,
  note: FileText,
  restart_request: RefreshCw,
  rotate_secret: Lock,
};

function ActionCard({
  action,
  onPick,
  disabled,
}: {
  action: ActionDef;
  onPick: () => void;
  disabled?: boolean;
}) {
  const Icon = iconForAction[action.id] ?? ShieldAlert;
  const risk = RISK_META[action.risk];
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={disabled}
      className="group flex w-full items-start gap-2.5 rounded-xl border border-[var(--hairline)] bg-white/[0.02] p-2.5 text-left transition hover:border-[#38bdf8aa] hover:bg-[#38bdf810] disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="mt-0.5 rounded-md border border-[var(--hairline)] bg-black/30 p-1.5 text-[var(--text-soft)] group-hover:text-[#38bdf8]">
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-semibold text-[var(--text)]">{action.label}</span>
          <span
            className="mono shrink-0 rounded px-1 py-0.5 text-[8px] uppercase tracking-wide"
            style={{ color: risk.color, background: `${risk.color}18`, border: `1px solid ${risk.color}33` }}
          >
            {risk.label}
          </span>
        </span>
        <span className="mt-0.5 block text-[10px] leading-relaxed text-[var(--text-muted)]">{action.description}</span>
      </span>
    </button>
  );
}

export function ActionDialog({
  pending,
  busy,
  onCancel,
  onSubmit,
}: {
  pending: { action: ActionDef; node?: GraphNodeDTO; incidentId?: string } | null;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (request: ActionRequest) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [value, setValue] = useState("");

  useEffect(() => {
    // Deliberate reset of the confirmation form when a different action is picked.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReason("");
    setValue(pending?.action.options?.[0]?.value ?? "");
  }, [pending]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  if (!pending) return null;
  const { action, node, incidentId } = pending;
  const risk = RISK_META[action.risk];
  const needsReason = Boolean(action.requiresReason);
  const reasonOk = !needsReason || reason.trim().length >= 4;

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center">
      <div className="panel w-full max-w-md overflow-hidden rise-in" role="dialog" aria-modal="true" aria-label={action.label}>
        <div className="flex items-start justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3">
          <div>
            <p className="kicker">Confirm operator action</p>
            <h3 className="mt-0.5 text-[14px] font-semibold">{action.label}</h3>
            <p className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">
              {node ? `${node.label} · ${node.subtitle}` : incidentId ? `Incident ${incidentId}` : "Platform"}
            </p>
          </div>
          <button type="button" onClick={onCancel} className="rounded p-1 text-[var(--text-muted)] hover:text-white" aria-label="Close dialog">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3 px-4 py-3.5">
          <p className="text-[11px] leading-relaxed text-[var(--text-soft)]">{action.description}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="mono rounded px-1.5 py-0.5 text-[9px] uppercase tracking-wide"
              style={{ color: risk.color, background: `${risk.color}18`, border: `1px solid ${risk.color}44` }}
            >
              {risk.label}
            </span>
            {action.mode === "queue" ? (
              <span className="mono rounded border border-[#fbbf2444] bg-[#fbbf2414] px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[#fbbf24]">
                queued · not executed
              </span>
            ) : (
              <span className="mono rounded border border-[#34d39944] bg-[#34d39914] px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[#34d399]">
                executes against live state
              </span>
            )}
            <span className="mono inline-flex items-center gap-1 text-[9px] text-[var(--text-muted)]">
              <Lock className="h-2.5 w-2.5" /> audit-logged
            </span>
          </div>

          {action.options ? (
            <label className="block">
              <span className="kicker">{action.paramLabel ?? "Option"}</span>
              <select
                value={value}
                onChange={(event) => setValue(event.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--hairline)] bg-[#0a1120] px-2.5 py-2 text-[11.5px] text-[var(--text)] outline-none focus:border-[#38bdf8]"
              >
                {action.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label className="block">
            <span className="kicker">
              Operator reason {needsReason ? <span className="text-[#fb7185]">*required</span> : "(optional)"}
            </span>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder={
                action.id === "restart_request"
                  ? "e.g. memory pressure after deploy, needs owner-approved restart"
                  : "Context that will be stored in the audit trail"
              }
              className="mt-1 w-full resize-none rounded-lg border border-[var(--hairline)] bg-[#0a1120] px-2.5 py-2 text-[11.5px] text-[var(--text)] outline-none placeholder:text-[var(--text-muted)] focus:border-[#38bdf8]"
            />
            <span className="mono mt-1 block text-right text-[9px] text-[var(--text-muted)]">{reason.length}/500</span>
          </label>

          {action.mode === "queue" ? (
            <p className="rounded-lg border border-[#fbbf2440] bg-[#fbbf2410] px-2.5 py-2 text-[10px] leading-relaxed text-[#fbbf24]">
              This console cannot execute privileged infrastructure changes. The request is written to the
              audit trail as <strong>queued</strong> and must be approved out-of-band by the platform owner.
            </p>
          ) : null}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-[var(--hairline)] px-4 py-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[var(--hairline)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-soft)] hover:border-[var(--hairline-strong)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !reasonOk}
            onClick={() =>
              void onSubmit({
                actionId: action.id,
                nodeId: node?.id,
                incidentId,
                reason: reason.trim() || undefined,
                value: value || undefined,
              })
            }
            className="rounded-lg px-3 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45"
            style={{
              background: `linear-gradient(135deg, ${RISK_TONE[action.risk]}, ${action.risk === "high" ? "#f43f5e" : "#818cf8"})`,
              color: "#04101d",
            }}
          >
            {busy ? "Working…" : action.mode === "queue" ? "Queue request" : "Confirm action"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function NodeDrawer({
  open,
  detail,
  loading,
  onClose,
  onSelectNode,
  onRunAction,
  onSyncNode,
  syncing,
  busy,
  now,
}: {
  open: boolean;
  detail: NodeDetailPayload | null;
  loading: boolean;
  onClose: () => void;
  onSelectNode: (id: string) => void;
  onRunAction: (request: ActionRequest) => Promise<ActionResultLite>;
  onSyncNode: (id: string) => Promise<void>;
  syncing: boolean;
  busy: boolean;
  now: number;
}) {
  const [tab, setTab] = useState<Tab>("overview");
  const [pending, setPending] = useState<{ action: ActionDef; node?: GraphNodeDTO; incidentId?: string } | null>(null);
  const [localBusy, setLocalBusy] = useState(false);

  useEffect(() => {
    // Deliberate: a newly inspected node always opens on the overview tab.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) setTab("overview");
  }, [open, detail?.node.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, pending]);

  const node = detail?.node;
  const incidents = detail?.incidents ?? [];
  const openIncidents = incidents.filter((incident) => incident.status !== "resolved");

  const facts = useMemo(() => Object.entries(node?.metadata ?? {}), [node]);
  const latencyHistory = useMemo(
    () => (detail?.probes ?? []).slice().reverse().map((probe) => probe.latencyMs ?? 0),
    [detail],
  );

  if (!open) return null;

  const handleIncidentAct = (incident: IncidentDTO, actionId: string) => {
    const action = INCIDENT_ACTIONS.find((entry) => entry.id === actionId);
    if (!action) return;
    if (actionId === "acknowledge") {
      void onRunAction({ actionId, nodeId: node?.id, incidentId: incident.id });
      return;
    }
    setPending({ action, node, incidentId: incident.id });
  };

  return (
    <>
      <div className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <aside
        className="drawer-in fixed inset-y-0 right-0 z-[70] flex w-full flex-col border-l border-[var(--hairline-strong)] bg-[#080d19] shadow-[-30px_0_80px_rgba(0,0,0,0.6)] sm:w-[520px]"
        role="dialog"
        aria-modal="true"
        aria-label={node ? `${node.label} details` : "Service details"}
      >
        {loading && !node ? (
          <div className="space-y-3 p-5">
            <div className="skeleton h-5 w-40 rounded" />
            <div className="skeleton h-16 w-full rounded-xl" />
            <div className="skeleton h-40 w-full rounded-xl" />
          </div>
        ) : !node ? (
          <div className="p-6">
            <EmptyState title="Service not found" hint="Pick another node from the graph." />
            <button type="button" onClick={onClose} className="mt-3 w-full rounded-lg border border-[var(--hairline)] px-3 py-2 text-xs">
              Close
            </button>
          </div>
        ) : (
          <>
            <header className="border-b border-[var(--hairline)] bg-gradient-to-b from-white/[0.045] to-transparent px-4 pb-3 pt-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="mono rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-[0.14em]"
                      style={{
                        color: ZONE_TONE[node.zone],
                        borderColor: `${ZONE_TONE[node.zone]}44`,
                        background: `${ZONE_TONE[node.zone]}16`,
                      }}
                    >
                      {ZONE_LABEL[node.zone]}
                    </span>
                    <StatusPill status={node.status} muted={Boolean(node.mutedUntil)} />
                    {node.maintenance ? (
                      <span className="mono rounded border border-[#a78bfa44] bg-[#a78bfa16] px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[#a78bfa]">
                        maintenance
                      </span>
                    ) : null}
                  </div>
                  <h2 className="mt-1.5 truncate text-[19px] font-semibold tracking-tight">{node.label}</h2>
                  <p className="mono mt-0.5 truncate text-[10px] text-[var(--text-muted)]">{node.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close details"
                  className="rounded-lg border border-[var(--hairline)] p-1.5 text-[var(--text-muted)] transition hover:border-[#38bdf8] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-1.5">
                {[
                  { label: "Latency", value: latencyLabel(node.latencyMs) },
                  { label: "Owner", value: node.owner },
                  { label: "Criticality", value: node.criticality },
                ].map((item) => (
                  <div key={item.label} className="panel-flat px-2 py-1.5">
                    <p className="kicker text-[8px]">{item.label}</p>
                    <p className="mono mt-0.5 truncate text-[10.5px] text-[var(--text)]">{item.value}</p>
                  </div>
                ))}
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => void onSyncNode(node.id)}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#38bdf855] bg-[#38bdf814] px-2.5 py-1.5 text-[10.5px] font-semibold text-[#38bdf8] transition hover:bg-[#38bdf822] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
                  {syncing ? "Probing…" : "Live probe"}
                </button>
                {node.endpoint ? (
                  <a
                    href={node.endpoint}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hairline)] px-2.5 py-1.5 text-[10.5px] font-semibold text-[var(--text-soft)] transition hover:border-[#a78bfa] hover:text-white"
                  >
                    <ExternalLink className="h-3 w-3" /> Open console
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={() => setTab("incidents")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hairline)] px-2.5 py-1.5 text-[10.5px] font-semibold text-[var(--text-soft)] transition hover:border-[#fb7185] hover:text-white"
                >
                  <Siren className="h-3 w-3" /> {openIncidents.length} incident{openIncidents.length === 1 ? "" : "s"}
                </button>
              </div>

              <div className="mt-3 flex gap-1 overflow-x-auto thin-scroll">
                {TABS.map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => setTab(entry)}
                    className="rounded-lg px-2.5 py-1.5 text-[10.5px] font-semibold capitalize transition"
                    style={{
                      color: tab === entry ? "#eaf3ff" : "var(--text-muted)",
                      background: tab === entry ? "rgba(56,189,248,0.14)" : "transparent",
                      border: `1px solid ${tab === entry ? "rgba(56,189,248,0.35)" : "transparent"}`,
                    }}
                  >
                    {entry}
                    {entry === "incidents" && openIncidents.length ? ` (${openIncidents.length})` : ""}
                  </button>
                ))}
              </div>
            </header>

            <div className="thin-scroll flex-1 overflow-y-auto px-4 py-3.5">
              {tab === "overview" ? (
                <div className="space-y-4">
                  <section>
                    <div className="flex items-center justify-between">
                      <p className="kicker">Live facts · from MCP tower</p>
                      <span className="mono text-[9px] text-[var(--text-muted)]">
                        checked {timeAgo(node.lastCheckedAt, now)}
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {facts.map(([key, value]) => (
                        <div key={key} className="panel-flat px-2 py-1.5">
                          <p className="mono text-[8.5px] uppercase tracking-wide text-[var(--text-muted)]">{key}</p>
                          <p className="mt-0.5 break-words text-[10.5px] leading-snug text-[var(--text)]" title={String(value)}>
                            {String(value)}
                          </p>
                        </div>
                      ))}
                      {facts.length === 0 ? (
                        <p className="col-span-2 text-[10.5px] text-[var(--text-muted)]">No metadata recorded for this node.</p>
                      ) : null}
                    </div>
                  </section>

                  <section>
                    <p className="kicker">Operator actions</p>
                    <div className="mt-1.5 space-y-1.5">
                      {ACTIONS.filter((action) =>
                        action.id === "maintenance_on"
                          ? !node.maintenance
                          : action.id === "maintenance_off"
                            ? node.maintenance
                            : action.id === "unmute"
                              ? Boolean(node.mutedUntil)
                              : true,
                      ).map((action) => (
                        <ActionCard
                          key={action.id}
                          action={action}
                          disabled={busy}
                          onPick={() => setPending({ action, node })}
                        />
                      ))}
                    </div>
                  </section>

                  {(detail?.blastRadius.length ?? 0) > 0 ? (
                    <section>
                      <p className="kicker">Blast radius · downstream dependents</p>
                      <div className="mt-1.5 space-y-1">
                        {detail?.blastRadius.map((entry) => (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => onSelectNode(entry.id)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--hairline)] px-2 py-1.5 text-left transition hover:border-[#38bdf877] hover:bg-white/[0.03]"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: STATUS_META[entry.status].color }} />
                              <span className="truncate text-[10.5px] text-[var(--text-soft)]">{entry.label}</span>
                            </span>
                            <span className="mono shrink-0 text-[9px] text-[var(--text-muted)]">hop {entry.depth}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  ) : null}
                </div>
              ) : null}

              {tab === "connections" ? (
                <div className="space-y-4">
                  {(["upstream", "downstream"] as const).map((direction) => {
                    const list = (detail?.neighbors ?? []).filter((neighbor) => neighbor.direction === direction);
                    return (
                      <section key={direction}>
                        <p className="kicker">
                          {direction === "upstream" ? "Upstream · depends on this" : "Downstream · this depends on"} ({list.length})
                        </p>
                        <div className="mt-1.5 space-y-1">
                          {list.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-[var(--hairline)] px-2.5 py-2 text-[10.5px] text-[var(--text-muted)]">
                              No {direction} edges recorded.
                            </p>
                          ) : null}
                          {list.map((neighbor) => (
                            <button
                              key={`${direction}-${neighbor.node.id}-${neighbor.kind}`}
                              type="button"
                              onClick={() => onSelectNode(neighbor.node.id)}
                              className="flex w-full items-center gap-2 rounded-lg border border-[var(--hairline)] bg-white/[0.018] px-2 py-1.5 text-left transition hover:border-[#38bdf877]"
                            >
                              {direction === "upstream" ? (
                                <ArrowUpRight className="h-3 w-3 shrink-0" style={{ color: EDGE_TONE[neighbor.kind] }} />
                              ) : (
                                <ArrowDownRight className="h-3 w-3 shrink-0" style={{ color: EDGE_TONE[neighbor.kind] }} />
                              )}
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[10.5px] font-medium text-[var(--text-soft)]">
                                  {neighbor.node.label}
                                </span>
                                <span className="mono block truncate text-[8.5px] text-[var(--text-muted)]">
                                  {neighbor.kind} · {neighbor.label ?? "dependency"}
                                </span>
                              </span>
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: STATUS_META[neighbor.node.status].color }} />
                            </button>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : null}

              {tab === "telemetry" ? (
                <div className="space-y-4">
                  <section className="panel-flat p-3">
                    <div className="flex items-center justify-between">
                      <p className="kicker">Probe latency · last {detail?.probes.length ?? 0} checks</p>
                      <span className="mono text-[9px] text-[var(--text-muted)]">
                        {latencyHistory.length > 1 ? `min ${Math.min(...latencyHistory)}ms` : "baseline"}
                      </span>
                    </div>
                    <div className="mt-2">
                      <Sparkline values={latencyHistory} width={440} height={86} color={STATUS_META[node.status].color} />
                    </div>
                    <div className="mono mt-2 flex items-center justify-between text-[9px] text-[var(--text-muted)]">
                      <span>source: {node.statusSource}</span>
                      <span>failures: {node.consecutiveFailures}</span>
                      <span>uptime: {node.uptimePct ? `${node.uptimePct}%` : "unreported"}</span>
                    </div>
                  </section>

                  <section>
                    <p className="kicker">Recorded probes</p>
                    <div className="mt-1.5 overflow-hidden rounded-lg border border-[var(--hairline)]">
                      <table className="w-full text-left">
                        <thead className="bg-white/[0.03]">
                          <tr className="mono text-[8.5px] uppercase tracking-wide text-[var(--text-muted)]">
                            <th className="px-2 py-1.5">Checked (UTC)</th>
                            <th className="px-2 py-1.5">Status</th>
                            <th className="px-2 py-1.5">Latency</th>
                            <th className="px-2 py-1.5">Source</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(detail?.probes ?? []).slice(0, 12).map((probe, index) => (
                            <tr key={`${probe.at}-${index}`} className="border-t border-[var(--hairline)]">
                              <td className="mono px-2 py-1.5 text-[9px] text-[var(--text-soft)]">{formatUtc(probe.at).slice(5)}</td>
                              <td className="px-2 py-1.5">
                                <span className="mono inline-flex items-center gap-1 text-[9px]" style={{ color: STATUS_META[probe.status].color }}>
                                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_META[probe.status].color }} />
                                  {STATUS_META[probe.status].label}
                                </span>
                              </td>
                              <td className="mono px-2 py-1.5 text-[9px] text-[var(--text-soft)]">{latencyLabel(probe.latencyMs)}</td>
                              <td className="mono truncate px-2 py-1.5 text-[9px] text-[var(--text-muted)]">{probe.source}</td>
                            </tr>
                          ))}
                          {(detail?.probes.length ?? 0) === 0 ? (
                            <tr>
                              <td colSpan={4} className="px-2 py-3 text-center text-[10px] text-[var(--text-muted)]">
                                No probes recorded yet — run a live probe.
                              </td>
                            </tr>
                          ) : null}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section>
                    <p className="kicker">Status timeline</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {(detail?.probes ?? []).slice(0, 20).map((probe, index) => (
                        <span
                          key={`dot-${probe.at}-${index}`}
                          title={`${formatUtc(probe.at)} · ${probe.status} · ${latencyLabel(probe.latencyMs)}`}
                          className="h-5 w-1.5 rounded-full"
                          style={{ background: STATUS_META[probe.status].color, opacity: 0.85 }}
                        />
                      ))}
                    </div>
                  </section>
                </div>
              ) : null}

              {tab === "incidents" ? (
                <div className="space-y-2.5">
                  {incidents.length === 0 ? (
                    <EmptyState title="No incidents on this node" hint="Live sync will open one automatically if a probe flips to degraded, critical or offline." />
                  ) : null}
                  {incidents.map((incident) => (
                    <IncidentRow key={incident.id} incident={incident} onOpenNode={onSelectNode} onAct={handleIncidentAct} />
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const action = ACTIONS.find((entry) => entry.id === "create_incident");
                      if (action) setPending({ action, node });
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--hairline-strong)] px-2.5 py-2 text-[10.5px] font-semibold text-[var(--text-soft)] transition hover:border-[#fb7185] hover:text-[#fb7185]"
                  >
                    <Siren className="h-3 w-3" /> File a new incident on {node.label}
                  </button>
                </div>
              ) : null}

              {tab === "activity" ? (
                <div className="space-y-1.5">
                  {(detail?.audit ?? []).length === 0 ? (
                    <EmptyState title="No operator activity yet" hint="Every probe, mute, incident and queued request for this node will appear here." />
                  ) : null}
                  {(detail?.audit ?? []).map((event) => (
                    <div key={event.id} className="rounded-lg border border-[var(--hairline)] bg-white/[0.018] px-2.5 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10.5px] font-semibold text-[var(--text-soft)]">{event.actionLabel}</p>
                        <OutcomeChip outcome={event.outcome} />
                      </div>
                      <p className="mono mt-0.5 text-[8.5px] text-[var(--text-muted)]">
                        {formatUtc(event.createdAt)} · {event.actor} · {event.risk}
                      </p>
                      {event.reason ? <p className="mt-1 text-[10px] leading-snug text-[var(--text-muted)]">“{event.reason}”</p> : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <footer className="flex items-center justify-between gap-2 border-t border-[var(--hairline)] bg-black/25 px-4 py-2.5">
              <span className="mono inline-flex items-center gap-1 text-[8.5px] text-[var(--text-muted)]">
                <Clock className="h-3 w-3" /> {formatUtc(node.lastCheckedAt)}
              </span>
              <div className="flex items-center gap-2">
                <span className="mono inline-flex items-center gap-1 text-[8.5px] text-[var(--text-muted)]">
                  <GitBranch className="h-3 w-3" /> {node.neighbors} edges
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const action = ACTIONS.find((entry) => entry.id === "note");
                    if (action) setPending({ action, node });
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--hairline)] px-2 py-1 text-[9.5px] font-semibold text-[var(--text-soft)] hover:border-[#38bdf8] hover:text-white"
                >
                  <FileText className="h-3 w-3" /> Note
                </button>
              </div>
            </footer>
          </>
        )}
      </aside>

      <ActionDialog
        pending={pending}
        busy={busy || localBusy}
        onCancel={() => setPending(null)}
        onSubmit={async (request) => {
          setLocalBusy(true);
          try {
            const result = await onRunAction(request);
            if (result.ok) setPending(null);
          } finally {
            setLocalBusy(false);
          }
        }}
      />
    </>
  );
}
