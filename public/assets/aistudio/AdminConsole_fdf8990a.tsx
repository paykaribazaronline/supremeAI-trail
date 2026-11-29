"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import GraphCanvas, { STATUS_COLOR } from "@/components/control-tower/GraphCanvas";
import NodeInspector from "@/components/control-tower/NodeInspector";
import {
  Chip,
  HealthBar,
  INCIDENT_STATUS_STYLE,
  Metric,
  RiskPill,
  SEVERITY_STYLE,
  StatusPill,
  clockTime,
  timeAgo,
} from "@/components/control-tower/ui";
import type {
  CapabilityView,
  GlobalCapability,
  GraphIncident,
  GraphPayload,
  NodeDetail,
} from "@/lib/graph-types";

type Tab = "topology" | "incidents" | "capabilities" | "audit" | "federation";
type Toast = { id: number; kind: "success" | "error" | "info"; message: string };

const NAV: Array<{ id: Tab; label: string; glyph: string; hint: string }> = [
  { id: "topology", label: "Service graph", glyph: "◈", hint: "Live topology" },
  { id: "incidents", label: "Incidents", glyph: "▲", hint: "Respond" },
  { id: "capabilities", label: "MCP capabilities", glyph: "❖", hint: "Tools & scopes" },
  { id: "audit", label: "Audit trail", glyph: "≡", hint: "Every action" },
  { id: "federation", label: "Federation", glyph: "⇄", hint: "Repos & endpoints" },
];

const KIND_FILTERS = [
  { id: "all", label: "All nodes" },
  { id: "core", label: "Core" },
  { id: "data", label: "Data" },
  { id: "platform", label: "Platform" },
  { id: "integration", label: "Integrations" },
  { id: "edge", label: "Edge" },
  { id: "client", label: "Clients" },
];

const SOURCE_URLS = {
  tower: "https://supremeai-mcp-tower-live.onrender.com",
  mcp: "https://supremeai-mcp-tower-live.onrender.com/mcp",
  health: "https://supremeai-mcp-tower-live.onrender.com/health",
  publicRepo: "https://github.com/Supremeai-bd/supremeai-public",
  coreRepo: "https://github.com/Supremeai-bd/supremeai",
  frontend: "https://supremeai-studio.pages.dev/",
};

export default function AdminConsole({
  initialGraph,
  initialNodeId = null,
}: {
  initialGraph: GraphPayload;
  initialNodeId?: string | null;
}) {
  const [graph, setGraph] = useState<GraphPayload>(initialGraph);
  const [tab, setTab] = useState<Tab>("topology");
  const [selectedId, setSelectedId] = useState<string | null>(initialNodeId);
  const [detail, setDetail] = useState<NodeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [issueOnly, setIssueOnly] = useState(false);
  const [liveTail, setLiveTail] = useState(true);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [token, setToken] = useState("");
  const [pending, setPending] = useState<{ title: string; body: string; confirmLabel: string; run: () => Promise<void> } | null>(null);
  const [auditLevel, setAuditLevel] = useState("all");
  const [capabilityState, setCapabilityState] = useState("all");
  const searchRef = useRef<HTMLInputElement | null>(null);
  const booted = useRef(false);

  const pushToast = useCallback((kind: Toast["kind"], message: string) => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, kind, message }]);
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 9000);
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/nodes/${id}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`Node detail failed (${res.status})`);
      setDetail((await res.json()) as NodeDetail);
    } catch (error) {
      pushToast("error", error instanceof Error ? error.message : "Could not load node");
    } finally {
      setDetailLoading(false);
    }
  }, [pushToast]);

  const selectNode = useCallback(
    (id: string) => {
      setSelectedId(id);
      setTab("topology");
      setDetail((current) => (current?.node.id === id ? current : null));
      void loadDetail(id);
    },
    [loadDetail],
  );

  const refreshGraph = useCallback(async (silent = false) => {
    try {
      const res = await fetch("/api/graph", { cache: "no-store" });
      if (!res.ok) throw new Error(`Graph refresh failed (${res.status})`);
      const data = (await res.json()) as GraphPayload;
      setGraph(data);
      if (!silent) pushToast("info", "Graph snapshot refreshed from PostgreSQL.");
    } catch (error) {
      if (!silent) pushToast("error", error instanceof Error ? error.message : "Could not refresh graph");
    }
  }, [pushToast]);

  const handleSync = useCallback(async (silent = false) => {
    setBusy("sync");
    if (!silent) pushToast("info", "Contacting SUPREMEAI MCP control tower…");
    try {
      const res = await fetch("/api/graph/sync", { method: "POST" });
      const data = (await res.json()) as { ok: boolean; message: string; graph?: GraphPayload };
      if (data.graph) setGraph(data.graph);
      else await refreshGraph(true);
      pushToast(data.ok ? "success" : "error", data.message);
    } catch (error) {
      pushToast("error", error instanceof Error ? error.message : "Tower sync failed");
    } finally {
      setBusy(null);
    }
  }, [pushToast, refreshGraph]);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const stale = !graph.lastSync || graph.lastSync.source !== "mcp-tower" || Date.now() - new Date(graph.lastSync.createdAt).getTime() > 5 * 60_000;
    if (!stale) return;
    // Deferred so the first paint is never blocked by a tower round-trip.
    const timer = setTimeout(() => void handleSync(true), 500);
    return () => clearTimeout(timer);
  }, [graph.lastSync, handleSync]);

  useEffect(() => {
    if (!selectedId) return;
    const timer = setTimeout(() => void loadDetail(selectedId), 0);
    return () => clearTimeout(timer);
  }, [selectedId, loadDetail]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedId) url.searchParams.set("node", selectedId);
    else url.searchParams.delete("node");
    window.history.replaceState({}, "", url);
  }, [selectedId]);

  useEffect(() => {
    if (!liveTail) return;
    const timer = setInterval(() => {
      void refreshGraph(true);
      if (selectedId) void loadDetail(selectedId);
    }, 90_000);
    return () => clearInterval(timer);
  }, [liveTail, selectedId, refreshGraph, loadDetail]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setUnlockOpen(false);
        setPending(null);
      }
      const target = event.target as HTMLElement | null;
      const typing = target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (event.key === "/" && !typing) {
        event.preventDefault();
        setTab("topology");
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const probeNode = useCallback(
    async (id: string) => {
      setBusy("probe");
      try {
        const res = await fetch(`/api/nodes/${id}/check`, { method: "POST" });
        const data = (await res.json()) as { ok: boolean; message: string };
        pushToast(data.ok ? "success" : "error", data.message);
        await refreshGraph(true);
        await loadDetail(id);
      } catch (error) {
        pushToast("error", error instanceof Error ? error.message : "Probe failed");
      } finally {
        setBusy(null);
      }
    },
    [pushToast, refreshGraph, loadDetail],
  );

  const acknowledgeNode = useCallback(
    async (id: string) => {
      setBusy("ack");
      try {
        const res = await fetch(`/api/nodes/${id}/ack`, { method: "POST" });
        const data = (await res.json()) as { ok: boolean; message: string };
        pushToast(data.ok ? "success" : "error", data.message);
        await refreshGraph(true);
        await loadDetail(id);
      } catch (error) {
        pushToast("error", error instanceof Error ? error.message : "Acknowledge failed");
      } finally {
        setBusy(null);
      }
    },
    [pushToast, refreshGraph, loadDetail],
  );

  const createIncident = useCallback(
    async (input: { serviceId: string; title: string; severity: string; summary: string }) => {
      setBusy("create-incident");
      try {
        const res = await fetch("/api/incidents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) throw new Error(data.error ?? "Could not open incident");
        pushToast("success", `Incident opened on ${input.serviceId} (${input.severity.toUpperCase()}).`);
        await refreshGraph(true);
        await loadDetail(input.serviceId);
      } catch (error) {
        pushToast("error", error instanceof Error ? error.message : "Could not open incident");
      } finally {
        setBusy(null);
      }
    },
    [pushToast, refreshGraph, loadDetail],
  );

  const updateIncidentStatus = useCallback(
    async (incidentId: number, status: string) => {
      setBusy(`incident-${incidentId}`);
      try {
        const res = await fetch(`/api/incidents/${incidentId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
        const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
        if (!res.ok || data.ok === false) throw new Error(data.message ?? data.error ?? "Update failed");
        pushToast("success", data.message ?? `Incident #${incidentId} updated.`);
        await refreshGraph(true);
        if (selectedId) await loadDetail(selectedId);
      } catch (error) {
        pushToast("error", error instanceof Error ? error.message : "Incident update failed");
      } finally {
        setBusy(null);
      }
    },
    [pushToast, refreshGraph, loadDetail, selectedId],
  );

  const performCapability = useCallback(
    async (capability: CapabilityView, action: "invoke" | "enable" | "disable") => {
      setBusy(`cap-${capability.id}`);
      try {
        const res = await fetch(`/api/capabilities/${capability.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        const data = (await res.json()) as { ok: boolean; message: string };
        pushToast(data.ok ? "success" : "error", data.message);
        await refreshGraph(true);
        if (selectedId) await loadDetail(selectedId);
      } catch (error) {
        pushToast("error", error instanceof Error ? error.message : "Capability action failed");
      } finally {
        setBusy(null);
      }
    },
    [pushToast, refreshGraph, loadDetail, selectedId],
  );

  const runCapabilityAction = useCallback(
    async (capability: CapabilityView, action: "invoke" | "enable" | "disable") => {
      if (action === "disable" || (action === "invoke" && (capability.approvalRequired || capability.riskLevel === "R3"))) {
        setPending({
          title:
            action === "disable"
              ? `Disable ${capability.name}?`
              : `Confirm high-risk tool call: ${capability.name}`,
          body:
            action === "disable"
              ? `This removes the capability from the operator surface. Every refusal is logged to the audit trail; the tower still enforces scope and risk.`
              : `${capability.riskLevel} capability with scope ${capability.requiredScope ?? "admin"}. Approval is required before the tower will execute it. The invocation and its result are written to the audit trail.`,
          confirmLabel: action === "disable" ? "Disable capability" : "Invoke with approval",
          run: () => performCapability(capability, action),
        });
        return;
      }
      await performCapability(capability, action);
    },
    [performCapability],
  );

  const unlockProtected = useCallback(async () => {
    if (!token.trim()) return;
    setBusy("unlock");
    try {
      const res = await fetch("/api/tower/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.trim() }),
      });
      const data = (await res.json()) as { ok: boolean; message: string };
      pushToast(data.ok ? "success" : "error", data.message);
      if (data.ok) {
        setToken("");
        setUnlockOpen(false);
        await refreshGraph(true);
        await handleSync(true);
      }
    } catch (error) {
      pushToast("error", error instanceof Error ? error.message : "Unlock failed");
    } finally {
      setBusy(null);
    }
  }, [token, pushToast, refreshGraph, handleSync]);

  const activeIncidents = useMemo(() => graph.incidents.filter((incident) => incident.status !== "resolved"), [graph.incidents]);
  const severityCounts = useMemo(() => {
    const counts: Record<string, number> = { sev1: 0, sev2: 0, sev3: 0, sev4: 0 };
    for (const incident of activeIncidents) counts[incident.severity] = (counts[incident.severity] ?? 0) + 1;
    return counts;
  }, [activeIncidents]);

  const nodeName = useCallback((id: string | null) => graph.nodes.find((node) => node.id === id)?.name ?? id ?? "platform", [graph.nodes]);

  const filteredCapabilities = useMemo(() => {
    return graph.capabilities.filter((capability) => {
      if (capabilityState !== "all" && capability.state !== capabilityState) return false;
      if (!query.trim()) return true;
      const needle = query.trim().toLowerCase();
      return `${capability.name} ${capability.serviceId} ${capability.requiredScope ?? ""}`.toLowerCase().includes(needle);
    });
  }, [graph.capabilities, capabilityState, query]);

  const filteredIncidents = useMemo(() => {
    if (!query.trim()) return graph.incidents;
    const needle = query.trim().toLowerCase();
    return graph.incidents.filter((incident) =>
      `${incident.title} ${incident.serviceName ?? ""} ${incident.severity} ${incident.status}`.toLowerCase().includes(needle),
    );
  }, [graph.incidents, query]);

  const filteredEvents = useMemo(() => {
    return graph.events.filter((event) => (auditLevel === "all" ? true : event.level === auditLevel));
  }, [graph.events, auditLevel]);

  const liveSweep = graph.lastSync?.source === "mcp-tower";
  const stats = graph.stats;

  return (
    <div className="min-h-screen bg-[#05080f] text-slate-200">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_18%_-10%,rgba(56,189,248,0.16),transparent_45%),radial-gradient(circle_at_85%_0%,rgba(52,211,153,0.10),transparent_40%)]" />

      <div className="relative flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-[232px] shrink-0 flex-col border-r border-white/5 bg-[#070b13]/80 px-3.5 py-5 backdrop-blur lg:flex">
          <div className="flex items-center gap-2.5 px-1.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl border border-sky-400/30 bg-gradient-to-br from-sky-500/30 to-emerald-400/10 font-semibold text-white">
              S
            </div>
            <div className="leading-tight">
              <p className="text-[13px] font-semibold tracking-wide text-white">SUPREMEAI</p>
              <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-sky-300/80">control tower</p>
            </div>
          </div>

          <nav className="mt-6 space-y-1">
            {NAV.map((item) => {
              const active = tab === item.id;
              const badge =
                item.id === "incidents" && activeIncidents.length > 0
                  ? activeIncidents.length
                  : item.id === "capabilities"
                    ? stats.lockedCapabilities
                    : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`group flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                    active ? "border border-sky-400/20 bg-sky-400/10 text-white" : "border border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-100"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className={`text-[13px] ${active ? "text-sky-300" : "text-slate-500 group-hover:text-slate-300"}`}>{item.glyph}</span>
                    <span>
                      <span className="block text-[12.5px] font-medium">{item.label}</span>
                      <span className="block font-mono text-[9px] uppercase tracking-[0.12em] text-slate-600">{item.hint}</span>
                    </span>
                  </span>
                  {badge ? (
                    <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 font-mono text-[9.5px] text-amber-300">{badge}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="mt-6 rounded-xl border border-white/5 bg-white/[0.03] p-3">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-slate-500">Fleet health</p>
              <span className={`font-mono text-[10px] ${stats.degraded + stats.down > 0 ? "text-amber-300" : "text-emerald-300"}`}>
                {stats.healthy}/{stats.total}
              </span>
            </div>
            <div className="mt-2">
              <HealthBar stats={stats} />
            </div>
            <dl className="mt-2.5 space-y-1 font-mono text-[10px]">
              <div className="flex justify-between"><dt className="text-slate-500">healthy</dt><dd className="text-emerald-300">{stats.healthy}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">degraded</dt><dd className="text-amber-300">{stats.degraded}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">down</dt><dd className="text-rose-300">{stats.down}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">unverified</dt><dd className="text-slate-300">{stats.unknown}</dd></div>
            </dl>
          </div>

          <div className="mt-3 rounded-xl border border-white/5 bg-white/[0.02] p-3">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-slate-500">Tower sweep</p>
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-300">
              <span className={`h-1.5 w-1.5 rounded-full ${liveSweep ? "bg-emerald-400" : "bg-amber-400"}`} />
              {liveSweep ? "live MCP data" : "baseline topology"}
            </p>
            <p className="mt-1 font-mono text-[9.5px] text-slate-500">{timeAgo(graph.lastSync?.createdAt ?? null)}</p>
            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={busy === "sync"}
              className="mt-2 w-full rounded-lg border border-sky-400/30 bg-sky-400/10 px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-sky-200 transition hover:bg-sky-400/20 disabled:opacity-50"
            >
              {busy === "sync" ? "sweeping…" : "run sweep"}
            </button>
          </div>

          <div className="mt-auto space-y-2 pt-4">
            <div className="space-y-1">
              <a href={SOURCE_URLS.publicRepo} target="_blank" rel="noreferrer" className="block truncate font-mono text-[10px] text-slate-500 transition hover:text-sky-300">↗ supremeai-public</a>
              <a href={SOURCE_URLS.coreRepo} target="_blank" rel="noreferrer" className="block truncate font-mono text-[10px] text-slate-500 transition hover:text-sky-300">↗ supremeai (core)</a>
              <a href={SOURCE_URLS.frontend} target="_blank" rel="noreferrer" className="block truncate font-mono text-[10px] text-slate-500 transition hover:text-sky-300">↗ studio deploy</a>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-white/5 bg-white/[0.03] px-2.5 py-2">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-sky-400 to-emerald-400 font-mono text-[10px] font-bold text-slate-900">PO</span>
              <span className="min-w-0">
                <span className="block truncate text-[11px] font-medium text-slate-200">Platform Owner</span>
                <span className="block font-mono text-[9px] uppercase tracking-[0.1em] text-slate-500">owner · MFA</span>
              </span>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 border-b border-white/5 bg-[#05080f]/85 backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
              <div className="lg:hidden">
                <div className="flex items-center gap-2">
                  <div className="grid h-8 w-8 place-items-center rounded-lg border border-sky-400/30 bg-sky-400/10 text-sm font-semibold text-white">S</div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-sky-300">control tower</span>
                </div>
              </div>
              <div className="hidden min-w-0 items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500 lg:flex">
                <span>Admin</span>
                <span className="text-slate-700">/</span>
                <span>Monitor</span>
                <span className="text-slate-700">/</span>
                <span className="text-slate-200">{NAV.find((item) => item.id === tab)?.label}</span>
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                <span className="hidden items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.14em] text-emerald-300 sm:inline-flex">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  </span>
                  production
                </span>
                <button
                  type="button"
                  onClick={() => setLiveTail((value) => !value)}
                  className={`rounded-lg border px-2.5 py-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] transition ${
                    liveTail ? "border-sky-400/30 bg-sky-400/10 text-sky-200" : "border-white/10 bg-white/5 text-slate-400"
                  }`}
                >
                  {liveTail ? "live tail on" : "live tail off"}
                </button>
                <button
                  type="button"
                  onClick={() => void refreshGraph()}
                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-300 transition hover:text-white"
                >
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => void handleSync()}
                  disabled={busy === "sync"}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-400/15 px-3 py-1.5 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-400/25 disabled:opacity-50"
                >
                  <span className={busy === "sync" ? "animate-spin" : ""}>⟳</span>
                  {busy === "sync" ? "Sweeping tower" : "Sync live sweep"}
                </button>
                <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pl-2.5 pr-3 sm:flex">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-gradient-to-br from-sky-400 to-emerald-400 font-mono text-[9px] font-bold text-slate-900">PO</span>
                  <span className="text-[11px] text-slate-300">Owner</span>
                </div>
              </div>
            </div>

            <div className="flex gap-1 overflow-x-auto border-t border-white/5 px-4 py-2 lg:hidden">
              {NAV.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] ${tab === item.id ? "bg-sky-400/15 text-sky-200" : "text-slate-400"}`}
                >
                  {item.glyph} {item.label}
                </button>
              ))}
            </div>
          </header>

          <div className="space-y-4 px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-white sm:text-[26px]">
                  {tab === "topology" ? "Federation service graph" : NAV.find((item) => item.id === tab)?.label}
                </h1>
                <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-slate-400">
                  {tab === "topology"
                    ? "Click any node to inspect live telemetry, walk the dependency blame path, invoke MCP tools and open or resolve incidents. Health values come from the Live MCP Tower sweep."
                    : tab === "incidents"
                      ? "Every open signal from the sweep and from operators, with acknowledge, mitigate and resolve actions written to the audit trail."
                      : tab === "capabilities"
                        ? "The persisted MCP manifest: risk level, required scope, approval gate and last invocation per capability."
                        : tab === "audit"
                          ? "Append-only operator and control-tower audit stream. Every probe, tool call and incident transition is recorded."
                          : "How this console is wired to the SupremeAI federation: MCP Tower, protected resources, both repositories and the deployed studio."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Chip tone={liveSweep ? "emerald" : "amber"}>{liveSweep ? "tower live" : "baseline"}</Chip>
                <Chip tone="sky">last sweep {timeAgo(graph.lastSync?.createdAt ?? null)}</Chip>
                {graph.tower.tokenPresent ? <Chip tone="amber">admin token loaded</Chip> : <Chip tone="slate">public scope</Chip>}
              </div>
            </div>

            <section className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-3.5">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Fleet availability</p>
                  <StatusPill status={stats.degraded + stats.down > 0 ? "degraded" : "healthy"} />
                </div>
                <p className="mt-1.5 text-2xl font-semibold text-white">
                  {stats.healthy + stats.degraded}<span className="text-sm text-slate-500">/{stats.total} online</span>
                </p>
                <div className="mt-2"><HealthBar stats={stats} /></div>
                <p className="mt-1.5 font-mono text-[10px] text-slate-500">{stats.uptime.toFixed(2)}% aggregate uptime · {stats.edges} edges</p>
              </div>

              <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-3.5">
                <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Probe latency</p>
                <p className="mt-1.5 text-2xl font-semibold text-white">
                  {stats.avgLatencyMs}<span className="text-sm text-slate-500"> ms avg</span>
                </p>
                <p className="mt-1 font-mono text-[10px] text-slate-500">p95 {stats.p95LatencyMs} ms · {stats.criticalEdges} critical links</p>
                <div className="mt-3 flex items-center gap-1">
                  {graph.nodes
                    .slice()
                    .sort((a, b) => (b.latencyMs ?? 0) - (a.latencyMs ?? 0))
                    .slice(0, 10)
                    .map((node) => (
                      <button
                        key={node.id}
                        type="button"
                        title={`${node.name} · ${node.latencyMs ?? "—"} ms`}
                        onClick={() => selectNode(node.id)}
                        className="h-6 flex-1 rounded-sm transition hover:opacity-80"
                        style={{ backgroundColor: STATUS_COLOR[node.status] ?? STATUS_COLOR.unknown, opacity: 0.35 + Math.min(0.65, (node.latencyMs ?? 0) / 1800) }}
                      />
                    ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setTab("incidents")}
                className="rounded-2xl border border-white/5 bg-white/[0.03] p-3.5 text-left transition hover:border-rose-400/30 hover:bg-rose-400/[0.04]"
              >
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Open incidents</p>
                  <span className="font-mono text-[9.5px] text-rose-300">respond →</span>
                </div>
                <p className="mt-1.5 text-2xl font-semibold text-white">{activeIncidents.length}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {Object.entries(severityCounts).map(([sev, count]) => (
                    <span key={sev} className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase ${SEVERITY_STYLE[sev]}`}>
                      {sev} {count}
                    </span>
                  ))}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTab("capabilities")}
                className="rounded-2xl border border-white/5 bg-white/[0.03] p-3.5 text-left transition hover:border-amber-400/30 hover:bg-amber-400/[0.03]"
              >
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">MCP capabilities</p>
                  <span className="font-mono text-[9.5px] text-amber-300">{stats.lockedCapabilities} locked</span>
                </div>
                <p className="mt-1.5 text-2xl font-semibold text-white">{stats.capabilities}</p>
                <p className="mt-1 font-mono text-[10px] text-slate-500">tools · resources · approval gates</p>
                <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/5">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-sky-400"
                    style={{ width: `${Math.max(4, 100 - (stats.lockedCapabilities / Math.max(1, stats.capabilities)) * 100)}%` }}
                  />
                </div>
              </button>
            </section>

            {tab === "topology" ? (
              <>
                <section className="rounded-2xl border border-white/5 bg-white/[0.02] p-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {KIND_FILTERS.map((filter) => (
                        <button
                          key={filter.id}
                          type="button"
                          onClick={() => setKindFilter(filter.id)}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                            kindFilter === filter.id ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
                          }`}
                        >
                          {filter.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setIssueOnly((value) => !value)}
                      className={`rounded-lg border px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition ${
                        issueOnly ? "border-amber-400/40 bg-amber-400/15 text-amber-200" : "border-white/10 bg-white/5 text-slate-400"
                      }`}
                    >
                      issues only
                    </button>
                    <div className="relative ml-auto w-full sm:w-64">
                      <input
                        ref={searchRef}
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search nodes, tags, owners…  ( / )"
                        className="w-full rounded-lg border border-white/10 bg-[#070b13] px-3 py-1.5 text-[12px] text-slate-200 outline-none transition placeholder:text-slate-600 focus:border-sky-400/50"
                      />
                      {query ? (
                        <button
                          type="button"
                          onClick={() => setQuery("")}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-500 hover:text-slate-200"
                        >
                          ✕
                        </button>
                      ) : null}
                    </div>
                  </div>
                </section>

                <section className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_390px]">
                  <div className="min-w-0">
                    <GraphCanvas
                      nodes={graph.nodes}
                      edges={graph.edges}
                      selectedId={selectedId}
                      onSelect={selectNode}
                      issueOnly={issueOnly}
                      kindFilter={kindFilter}
                      query={query}
                    />
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-3">
                        <div className="flex items-center justify-between">
                          <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Active incidents</p>
                          <button type="button" onClick={() => setTab("incidents")} className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-sky-300 hover:text-sky-200">
                            all incidents →
                          </button>
                        </div>
                        <ul className="mt-2 space-y-1.5">
                          {activeIncidents.slice(0, 4).map((incident) => (
                            <li key={incident.id}>
                              <button
                                type="button"
                                onClick={() => incident.serviceId && selectNode(incident.serviceId)}
                                className="flex w-full items-start gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-2.5 py-2 text-left transition hover:border-sky-400/30 hover:bg-sky-400/5"
                              >
                                <span className={`mt-0.5 rounded border px-1 py-0.5 font-mono text-[9px] uppercase ${SEVERITY_STYLE[incident.severity]}`}>{incident.severity}</span>
                                <span className="min-w-0">
                                  <span className="block truncate text-[11.5px] text-slate-200">{incident.title}</span>
                                  <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-slate-500">
                                    {incident.serviceName ?? "platform"} · {incident.status} · {timeAgo(incident.updatedAt)}
                                  </span>
                                </span>
                              </button>
                            </li>
                          ))}
                          {activeIncidents.length === 0 ? <li className="py-3 text-center text-[11px] text-slate-500">No active incidents — fleet nominal.</li> : null}
                        </ul>
                      </div>

                      <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-3">
                        <div className="flex items-center justify-between">
                          <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Live audit stream</p>
                          <button type="button" onClick={() => setTab("audit")} className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-sky-300 hover:text-sky-200">
                            full trail →
                          </button>
                        </div>
                        <ul className="mt-2 space-y-1.5">
                          {graph.events.slice(0, 4).map((event) => (
                            <li key={event.id} className="flex items-start gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-2.5 py-2">
                              <span
                                className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                                  event.level === "success" ? "bg-emerald-400" : event.level === "warn" ? "bg-amber-400" : event.level === "critical" ? "bg-rose-400" : "bg-sky-400"
                                }`}
                              />
                              <span className="min-w-0">
                                <span className="block truncate font-mono text-[10px] text-slate-300">{event.action}</span>
                                <span className="block truncate text-[10.5px] text-slate-500">{event.detail}</span>
                                <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-slate-600">{clockTime(event.createdAt)} · {event.serviceName ?? "platform"}</span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>

                  <div className="xl:sticky xl:top-[76px] xl:h-[calc(100vh-88px)]">
                    <NodeInspector
                      key={detail?.node.id ?? "awaiting-selection"}
                      detail={detail}
                      loading={detailLoading}
                      onClose={() => {
                        setSelectedId(null);
                        setDetail(null);
                      }}
                      onSelectNode={selectNode}
                      busy={busy}
                      onProbe={probeNode}
                      onAckIncidents={acknowledgeNode}
                      onCreateIncident={createIncident}
                      onUpdateIncident={updateIncidentStatus}
                      onCapabilityAction={runCapabilityAction}
                      onUnlock={() => setUnlockOpen(true)}
                    />
                  </div>
                </section>
              </>
            ) : null}

            {tab === "incidents" ? (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/5 bg-white/[0.02] p-2.5">
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Filter incidents by service, severity or status…"
                    className="w-full rounded-lg border border-white/10 bg-[#070b13] px-3 py-1.5 text-[12px] text-slate-200 outline-none focus:border-sky-400/50 sm:w-80"
                  />
                  <div className="flex gap-1.5">
                    <Chip tone="slate">{filteredIncidents.length} total</Chip>
                    <Chip tone="amber">{activeIncidents.length} active</Chip>
                  </div>
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  {filteredIncidents.map((incident) => (
                    <article key={incident.id} className="rounded-2xl border border-white/5 bg-white/[0.02] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase ${SEVERITY_STYLE[incident.severity]}`}>{incident.severity}</span>
                          <span className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] uppercase ${INCIDENT_STATUS_STYLE[incident.status]}`}>{incident.status}</span>
                          <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-slate-500">{incident.source}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => incident.serviceId && selectNode(incident.serviceId)}
                          className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 font-mono text-[10px] text-sky-300 transition hover:border-sky-400/40 hover:text-sky-200"
                        >
                          {incident.serviceName ?? "platform"} →
                        </button>
                      </div>
                      <h3 className="mt-2 text-[13px] font-medium leading-snug text-slate-100">{incident.title}</h3>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-slate-400">{incident.summary}</p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-2">
                        <span className="font-mono text-[9.5px] text-slate-500">
                          #{incident.id} · {incident.assignedTo} · opened {timeAgo(incident.createdAt)}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {incident.status === "open" ? (
                            <ActionButton label="Acknowledge" busy={busy === `incident-${incident.id}`} onClick={() => void updateIncidentStatus(incident.id, "investigating")} />
                          ) : null}
                          {incident.status !== "resolved" && incident.status !== "mitigated" ? (
                            <ActionButton label="Mitigate" busy={busy === `incident-${incident.id}`} onClick={() => void updateIncidentStatus(incident.id, "mitigated")} />
                          ) : null}
                          {incident.status !== "resolved" ? (
                            <ActionButton label="Resolve" tone="emerald" busy={busy === `incident-${incident.id}`} onClick={() => void updateIncidentStatus(incident.id, "resolved")} />
                          ) : (
                            <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-emerald-400">closed</span>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                  {filteredIncidents.length === 0 ? <p className="text-xs text-slate-500">No incidents match that filter.</p> : null}
                </div>
              </section>
            ) : null}

            {tab === "capabilities" ? (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/5 bg-white/[0.02] p-2.5">
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search capability, scope or service…"
                    className="w-full rounded-lg border border-white/10 bg-[#070b13] px-3 py-1.5 text-[12px] text-slate-200 outline-none focus:border-sky-400/50 sm:w-80"
                  />
                  <div className="flex flex-wrap gap-1">
                    {["all", "available", "locked", "disabled"].map((state) => (
                      <button
                        key={state}
                        type="button"
                        onClick={() => setCapabilityState(state)}
                        className={`rounded-lg px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition ${
                          capabilityState === state ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5"
                        }`}
                      >
                        {state}
                      </button>
                    ))}
                  </div>
                  <span className="ml-auto font-mono text-[10px] text-slate-500">{filteredCapabilities.length} shown</span>
                </div>

                <div className="overflow-hidden rounded-2xl border border-white/5 bg-white/[0.02]">
                  <div className="hidden grid-cols-[minmax(0,1.6fr)_120px_80px_100px_110px_150px] gap-2 border-b border-white/5 px-3.5 py-2 font-mono text-[9px] uppercase tracking-[0.14em] text-slate-500 md:grid">
                    <span>capability</span>
                    <span>service</span>
                    <span>risk</span>
                    <span>state</span>
                    <span>last call</span>
                    <span className="text-right">action</span>
                  </div>
                  <ul className="divide-y divide-white/5">
                    {filteredCapabilities.map((capability) => (
                      <CapabilityRow
                        key={capability.id}
                        capability={capability}
                        busy={busy === `cap-${capability.id}`}
                        onAction={runCapabilityAction}
                        onSelectNode={selectNode}
                      />
                    ))}
                  </ul>
                  {filteredCapabilities.length === 0 ? <p className="px-3.5 py-6 text-center text-xs text-slate-500">No capabilities match.</p> : null}
                </div>
              </section>
            ) : null}

            {tab === "audit" ? (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/5 bg-white/[0.02] p-2.5">
                  {["all", "success", "info", "warn", "critical"].map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setAuditLevel(level)}
                      className={`rounded-lg px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition ${
                        auditLevel === level ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5"
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                  <span className="ml-auto font-mono text-[10px] text-slate-500">{filteredEvents.length} events · newest first</span>
                </div>
                <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-3.5">
                  <ol className="relative space-y-3 border-l border-white/10 pl-4">
                    {filteredEvents.map((event) => (
                      <li key={event.id} className="relative">
                        <span
                          className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-[#05080f] ${
                            event.level === "success" ? "bg-emerald-400" : event.level === "warn" ? "bg-amber-400" : event.level === "critical" ? "bg-rose-400" : "bg-sky-400"
                          }`}
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-slate-500">{clockTime(event.createdAt)}</span>
                          <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-300">{event.action}</span>
                          {event.serviceId ? (
                            <button type="button" onClick={() => selectNode(event.serviceId!)} className="font-mono text-[9.5px] text-sky-300 hover:text-sky-200">
                              {event.serviceName} →
                            </button>
                          ) : null}
                          <span className="font-mono text-[9.5px] text-slate-600">by {event.actor}</span>
                        </div>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-400">{event.detail}</p>
                      </li>
                    ))}
                  </ol>
                  {filteredEvents.length === 0 ? <p className="text-xs text-slate-500">No audit events at that level.</p> : null}
                </div>
              </section>
            ) : null}

            {tab === "federation" ? (
              <section className="grid gap-3 lg:grid-cols-2">
                <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4">
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">MCP control tower</p>
                    <StatusPill status={liveSweep ? "healthy" : "unknown"} />
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-white">supremeai-control-tower</h3>
                  <p className="mt-1 font-mono text-[10px] break-all text-slate-500">{SOURCE_URLS.mcp}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Metric label="Transport" value={<span className="text-sm">streamable-http</span>} hint="MCP 2024-11-05" />
                    <Metric label="Sweep" value={<span className="text-sm">{liveSweep ? "live" : "baseline"}</span>} hint={timeAgo(graph.lastSync?.createdAt ?? null)} />
                    <Metric label="Providers" value={<span className="text-sm">{graph.lastSync?.total ?? 0}</span>} hint={`${graph.lastSync?.healthy ?? 0} healthy · ${graph.lastSync?.degraded ?? 0} degraded`} />
                    <Metric label="Protected graph" value={<span className="text-sm">{graph.tower.tokenPresent ? "unlocked" : "locked"}</span>} hint={graph.tower.tokenPresent ? "token in memory" : "admin token required"} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <a href={SOURCE_URLS.health} target="_blank" rel="noreferrer" className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-300 transition hover:text-white">↗ /health</a>
                    <a href={SOURCE_URLS.mcp} target="_blank" rel="noreferrer" className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-300 transition hover:text-white">↗ /mcp</a>
                    <button type="button" onClick={() => setUnlockOpen(true)} className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-200 transition hover:bg-amber-400/20">
                      {graph.tower.tokenPresent ? "Rotate admin token" : "🔒 Unlock protected resources"}
                    </button>
                  </div>
                  <p className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-2.5 text-[11px] leading-relaxed text-amber-200/80">
                    {graph.tower.tokenPresent
                      ? "A bearer token is currently held in process memory only. It is never written to Postgres, never exposed to the browser bundle, and is discarded when the server restarts."
                      : "Dependency graph and client registry are protected MCP resources. Reads stay visibly locked until an owner token with admin scope is verified server-side."}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Federation sources</p>
                  <ul className="mt-2 space-y-2">
                    {[
                      { label: "supremeai-public", hint: "MIT frontend · desktop · android (public repo, cloned for this console)", href: SOURCE_URLS.publicRepo, tag: "public" },
                      { label: "supremeai", hint: "Private core · gateway · browser relay · MCP tower", href: SOURCE_URLS.coreRepo, tag: "private" },
                      { label: "supremeai-studio.pages.dev", hint: "Deployed React 19 studio on Cloudflare Pages", href: SOURCE_URLS.frontend, tag: "deploy" },
                    ].map((source) => (
                      <li key={source.label}>
                        <a href={source.href} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2.5 transition hover:border-sky-400/30 hover:bg-sky-400/5">
                          <span className="min-w-0">
                            <span className="block truncate text-[12px] font-medium text-slate-200">{source.label}</span>
                            <span className="block truncate text-[10.5px] text-slate-500">{source.hint}</span>
                          </span>
                          <Chip tone="sky">{source.tag} ↗</Chip>
                        </a>
                      </li>
                    ))}
                  </ul>

                  <p className="mt-4 font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Last sync run</p>
                  <div className="mt-2 rounded-xl border border-white/5 bg-black/25 p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Chip tone={graph.lastSync?.status === "ok" ? "emerald" : "amber"}>{graph.lastSync?.status ?? "unknown"}</Chip>
                      <Chip tone="slate">{graph.lastSync?.source ?? "baseline"}</Chip>
                      <span className="font-mono text-[9.5px] text-slate-500">{graph.lastSync?.durationMs ?? 0} ms · {timeAgo(graph.lastSync?.createdAt ?? null)}</span>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{graph.lastSync?.detail}</p>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4 lg:col-span-2">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Dependency provenance</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <Metric
                      label="Live edges"
                      value={graph.edges.filter((edge) => edge.provenance === "live").length}
                      hint="reported by protected MCP resource"
                    />
                    <Metric
                      label="Modelled edges"
                      value={graph.edges.filter((edge) => edge.provenance !== "live").length}
                      hint="federation map seeded from architecture docs"
                    />
                    <Metric
                      label="Client registry"
                      value={Array.isArray((graph.nodes.find((node) => node.id === "mcp-clients")?.metadata as { clients?: unknown[] })?.clients) ? ((graph.nodes.find((node) => node.id === "mcp-clients")?.metadata as { clients?: unknown[] }).clients ?? []).length : "locked"}
                      hint="requires admin authentication"
                    />
                  </div>
                </div>
              </section>
            ) : null}
          </div>
        </main>
      </div>

      {unlockOpen ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => setUnlockOpen(false)}>
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0a1019] p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-amber-300">protected MCP resources</p>
                <h3 className="mt-1 text-base font-semibold text-white">Unlock dependency graph</h3>
              </div>
              <button type="button" onClick={() => setUnlockOpen(false)} className="text-slate-500 hover:text-white">✕</button>
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-slate-400">
              The tower requires admin authentication for <code className="font-mono text-sky-300">control-tower://system/dependencies</code> and{" "}
              <code className="font-mono text-sky-300">control-tower://clients/registry</code>. Paste an owner bearer token; it is verified against the live tower and kept in
              server memory only.
            </p>
            <form
              className="mt-3 space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                void unlockProtected();
              }}
            >
              <input
                type="password"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder="eyJhbGciOi… admin-scoped bearer token"
                autoComplete="off"
                className="w-full rounded-lg border border-white/10 bg-[#070b13] px-3 py-2 font-mono text-[11px] text-slate-200 outline-none focus:border-amber-400/50"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy === "unlock" || !token.trim()}
                  className="flex-1 rounded-lg border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-[12px] font-medium text-amber-200 transition hover:bg-amber-400/25 disabled:opacity-50"
                >
                  {busy === "unlock" ? "Verifying with tower…" : "Verify & unlock"}
                </button>
                <button type="button" onClick={() => setUnlockOpen(false)} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12px] text-slate-300">
                  Cancel
                </button>
              </div>
            </form>
            <p className="mt-2 font-mono text-[9.5px] leading-relaxed text-slate-500">
              Alternatively set <code className="text-slate-300">SUPREMEAI_MCP_TOKEN</code> in the server environment. No token is ever stored in Postgres or sent to the browser after exchange.
            </p>
          </div>
        </div>
      ) : null}

      {pending ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => setPending(null)}>
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0a1019] p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-amber-300">approval gate · step-up</p>
            <h3 className="mt-1 text-[15px] font-semibold text-white">{pending.title}</h3>
            <p className="mt-2 text-[11.5px] leading-relaxed text-slate-400">{pending.body}</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  const run = pending.run;
                  setPending(null);
                  await run();
                }}
                className="flex-1 rounded-lg border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-[12px] font-medium text-amber-200 transition hover:bg-amber-400/25"
              >
                {pending.confirmLabel}
              </button>
              <button type="button" onClick={() => setPending(null)} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12px] text-slate-300">
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(92vw,380px)] flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl border p-3 shadow-2xl backdrop-blur ${
              toast.kind === "success"
                ? "border-emerald-400/30 bg-emerald-950/85 text-emerald-100"
                : toast.kind === "error"
                  ? "border-rose-400/30 bg-rose-950/85 text-rose-100"
                  : "border-sky-400/30 bg-sky-950/85 text-sky-100"
            }`}
          >
            <div className="flex items-start gap-2">
              <span className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] opacity-70">{toast.kind}</span>
              <p className="min-w-0 flex-1 text-[11.5px] leading-relaxed">{toast.message}</p>
              <button type="button" onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))} className="text-[11px] opacity-60 hover:opacity-100">
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ActionButton({ label, onClick, busy, tone = "slate" }: { label: string; onClick: () => void; busy?: boolean; tone?: "slate" | "emerald" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={`rounded-lg border px-2 py-1 text-[10.5px] transition disabled:opacity-50 ${
        tone === "emerald"
          ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200 hover:bg-emerald-400/20"
          : "border-white/10 bg-white/5 text-slate-300 hover:text-white"
      }`}
    >
      {busy ? "…" : label}
    </button>
  );
}

function CapabilityRow({
  capability,
  busy,
  onAction,
  onSelectNode,
}: {
  capability: GlobalCapability;
  busy: boolean;
  onAction: (capability: CapabilityView, action: "invoke" | "enable" | "disable") => Promise<void>;
  onSelectNode: (id: string) => void;
}) {
  return (
    <li className="grid gap-2 px-3.5 py-2.5 md:grid-cols-[minmax(0,1.6fr)_120px_80px_100px_110px_150px] md:items-center">
      <div className="min-w-0">
        <p className="break-all font-mono text-[10.5px] text-slate-200">{capability.name}</p>
        <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-slate-600">
          {capability.kind} · {capability.requiredScope ?? "no scope"} {capability.approvalRequired ? "· approval" : ""}
        </p>
      </div>
      <button type="button" onClick={() => onSelectNode(capability.serviceId)} className="truncate text-left font-mono text-[10px] text-sky-300 hover:text-sky-200">
        {capability.nodeName} →
      </button>
      <span><RiskPill risk={capability.riskLevel} /></span>
      <span className={`font-mono text-[9.5px] uppercase tracking-[0.1em] ${capability.state === "available" ? "text-emerald-300" : capability.state === "locked" ? "text-amber-300" : "text-rose-300"}`}>
        {capability.state}
      </span>
      <span className="font-mono text-[9.5px] text-slate-500">{timeAgo(capability.lastInvokedAt)}</span>
      <span className="flex flex-wrap justify-start gap-1 md:justify-end">
        {capability.kind === "tool" ? (
          <button
            type="button"
            onClick={() => void onAction(capability, "invoke")}
            disabled={busy}
            className="rounded border border-sky-400/30 bg-sky-400/10 px-1.5 py-1 text-[10px] text-sky-200 transition hover:bg-sky-400/20 disabled:opacity-50"
          >
            {busy ? "calling…" : "invoke"}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => void onAction(capability, capability.state === "disabled" ? "enable" : "disable")}
          className="rounded border border-white/10 bg-white/5 px-1.5 py-1 text-[10px] text-slate-300 transition hover:text-white"
        >
          {capability.state === "disabled" ? "enable" : "disable"}
        </button>
      </span>
    </li>
  );
}
