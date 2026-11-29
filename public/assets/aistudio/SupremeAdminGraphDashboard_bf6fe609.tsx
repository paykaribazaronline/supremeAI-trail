"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Network,
  RefreshCw,
  Search,
  AlertTriangle,
  CheckCircle2,
  Orbit,
  Layers,
  Server,
  Compass,
  Table2,
  Terminal,
  Plus,
  RotateCcw,
  ExternalLink,
  GitBranch,
  Globe,
  Radio,
  Sparkles,
  X,
} from "lucide-react";
import {
  AdminGraphNode,
  AdminGraphEdge,
  AdminIncidentAlert,
  AdminActionLogItem,
  QuotaMetricItem,
  McpSnapshotRecord,
} from "./graphTypes";
import {
  InteractiveGraphCanvas,
  GraphLayoutMode,
} from "./InteractiveGraphCanvas";
import { NodeActionInspectorDrawer } from "./NodeActionInspectorDrawer";
import { WholeProjectConstellationView } from "./WholeProjectConstellationView";

type PrimaryViewTab =
  | "orbital"
  | "tiered"
  | "render-mesh"
  | "constellation"
  | "matrix"
  | "mcp-workbench";

export const SupremeAdminGraphDashboard: React.FC = () => {
  const [lang, setLang] = useState<"en" | "bn">("en");
  const [activeTab, setActiveTab] = useState<PrimaryViewTab>("tiered");

  const [nodes, setNodes] = useState<AdminGraphNode[]>([]);
  const [edges, setEdges] = useState<AdminGraphEdge[]>([]);
  const [alerts, setAlerts] = useState<AdminIncidentAlert[]>([]);
  const [actionsLog, setActionsLog] = useState<AdminActionLogItem[]>([]);
  const [quotaMetrics, setQuotaMetrics] = useState<QuotaMetricItem[]>([]);
  const [latestSnapshot, setLatestSnapshot] =
    useState<McpSnapshotRecord | null>(null);
  const [syncedLive, setSyncedLive] = useState<boolean>(true);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    "prov-supabase"
  );
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isExecutingAction, setIsExecutingAction] = useState<boolean>(false);
  const [lastActionResult, setLastActionResult] = useState<{
    summary: string;
    dryRun?: boolean;
    evidence?: Record<string, unknown>;
  } | null>(null);

  // Add Node Modal state
  const [showAddNodeModal, setShowAddNodeModal] = useState<boolean>(false);
  const [newNodeLabel, setNewNodeLabel] = useState<string>("");
  const [newNodeKind, setNewNodeKind] = useState<string>("service");
  const [newNodePlatform, setNewNodePlatform] = useState<string>("Render");
  const [newNodePath, setNewNodePath] = useState<string>("core/services/");
  const [newNodeConnectTo, setNewNodeConnectTo] = useState<string>("tower-mcp");

  const fetchGraphState = useCallback(async (forceLive = false) => {
    if (forceLive) setIsRefreshing(true);
    try {
      const res = await fetch(
        `/api/admin/graph${forceLive ? "?refresh=1" : ""}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (data?.ok) {
        setNodes(Array.isArray(data.nodes) ? data.nodes : []);
        setEdges(Array.isArray(data.edges) ? data.edges : []);
        setAlerts(Array.isArray(data.alerts) ? data.alerts : []);
        setActionsLog(Array.isArray(data.actionsLog) ? data.actionsLog : []);
        setQuotaMetrics(
          Array.isArray(data.quotaMetrics) ? data.quotaMetrics : []
        );
        setLatestSnapshot(data.latestSnapshot || null);
        setSyncedLive(Boolean(data.syncedLive ?? true));
      }
    } catch (err) {
      console.error("Failed to fetch graph state:", err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchGraphState(false);
    const timer = setInterval(() => {
      void fetchGraphState(false);
    }, 30000);
    return () => clearInterval(timer);
  }, [fetchGraphState]);

  const handleSelectNode = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    setLastActionResult(null);
  };

  const handleSelectEdge = (edgeId: string) => {
    setSelectedEdgeId(edgeId);
    setSelectedNodeId(null);
    setLastActionResult(null);
  };

  const handleExecuteAction = async (
    nodeId: string,
    actionType: string,
    mode: "live" | "dry-run" = "live",
    payload: Record<string, unknown> = {}
  ) => {
    setIsExecutingAction(true);
    try {
      const res = await fetch("/api/admin/graph/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nodeId,
          actionType,
          mode,
          actor: "admin@supremeai.bd",
          payload,
        }),
      });
      const data = await res.json();
      if (data?.ok) {
        setLastActionResult({
          summary: data.summary || data.message || "Action completed",
          dryRun: Boolean(data.dryRun),
          evidence: data.evidence,
        });
        await fetchGraphState(false);
      }
    } catch (err) {
      console.error("Action execution error:", err);
    } finally {
      setIsExecutingAction(false);
    }
  };

  const handleMoveNodePosition = async (
    nodeId: string,
    posX: number,
    posY: number
  ) => {
    setNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, posX, posY } : n))
    );
    try {
      await fetch("/api/admin/graph", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "move_node", nodeId, posX, posY }),
      });
    } catch {
      // ignore transient drag save failure
    }
  };

  const handleAddCustomNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNodeLabel.trim()) return;
    setIsExecutingAction(true);
    try {
      const res = await fetch("/api/admin/graph", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "add_node",
          label: newNodeLabel.trim(),
          kind: newNodeKind,
          platform: newNodePlatform,
          codebasePath: newNodePath.trim() || "core/services/",
          connectTo: newNodeConnectTo,
        }),
      });
      const data = await res.json();
      if (data?.ok) {
        setShowAddNodeModal(false);
        setNewNodeLabel("");
        await fetchGraphState(false);
        if (data.id) setSelectedNodeId(data.id);
      }
    } finally {
      setIsExecutingAction(false);
    }
  };

  const handleResetTopology = async () => {
    setIsRefreshing(true);
    try {
      await fetch("/api/admin/graph", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "reset_topology" }),
      });
      await fetchGraphState(true);
    } finally {
      setIsRefreshing(false);
    }
  };

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId]
  );

  const selectedEdge = useMemo(
    () => edges.find((e) => e.id === selectedEdgeId) || null,
    [edges, selectedEdgeId]
  );

  const openAlerts = useMemo(
    () => alerts.filter((a) => a.status !== "resolved"),
    [alerts]
  );

  const selectedNodeAlerts = useMemo(
    () =>
      selectedNodeId
        ? alerts.filter(
            (a) => a.nodeId === selectedNodeId && a.status !== "resolved"
          )
        : [],
    [alerts, selectedNodeId]
  );

  const healthyCount = nodes.filter((n) => n.status === "healthy").length;
  const degradedCount = nodes.filter((n) => n.status === "degraded").length;
  const driftCount = nodes.filter((n) => n.status === "drift").length;
  const criticalCount = nodes.filter(
    (n) => n.status === "critical" || n.status === "offline"
  ).length;

  return (
    <div className="min-h-screen bg-[#040812] text-slate-100 flex flex-col">
      {/* Top Unified SupremeAI Studio & Control Tower Command Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-xl px-4 sm:px-6 py-3">
        <div className="max-w-[1600px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Brand Title & Live Federation Provenance Badges */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500/25 to-blue-600/25 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-lg shadow-cyan-950/50">
                <Network className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                    {lang === "en"
                      ? "SupremeAI Studio · Admin Graph Cockpit"
                      : "সুপ্রিমএআই স্টুডিও · অ্যাডমিন গ্রাফ ককপিট"}
                  </h1>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 inline-flex items-center gap-1">
                    <Radio className="w-3 h-3 animate-pulse" />
                    <span>
                      {syncedLive ? "LIVE MCP TOWER" : "SNAPSHOT SYNCED"}
                    </span>
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 font-mono">
                  MCP Tower v{latestSnapshot?.towerVersion || "1.0.1"} ·{" "}
                  {latestSnapshot?.sweepCompletions || 147} sweeps ·{" "}
                  {nodes.length} nodes · {edges.length} edges
                </p>
              </div>
            </div>

            {/* External Verified Ecosystem Links */}
            <div className="hidden xl:flex items-center gap-1.5 pl-2 border-l border-slate-800 text-[11px] font-mono">
              <a
                href="https://supremeai-mcp-tower-live.onrender.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-cyan-300 inline-flex items-center gap-1"
              >
                <span>🗼 MCP Tower</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://github.com/Supremeai-bd/supremeai-public"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 inline-flex items-center gap-1"
              >
                <GitBranch className="w-3 h-3 text-amber-400" />
                <span>
                  supremeai-public ({latestSnapshot?.githubPublicHeadSha || "9cad911"})
                </span>
              </a>
              <a
                href="https://github.com/Supremeai-bd/supremeai"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 inline-flex items-center gap-1"
              >
                <GitBranch className="w-3 h-3 text-violet-400" />
                <span>
                  supremeai ({latestSnapshot?.githubCoreHeadSha || "b5ebd12"})
                </span>
              </a>
              <a
                href="https://supremeai-studio.pages.dev/"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-emerald-300 inline-flex items-center gap-1"
              >
                <Globe className="w-3 h-3" />
                <span>
                  supremeai-studio.pages.dev ({latestSnapshot?.studioLatencyMs || 42}ms)
                </span>
              </a>
            </div>
          </div>

          {/* Right Global Controls: Add Node, Reset, Bilingual Switch, Live Probe */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Live Health Counters Pill */}
            <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono">
              <span className="text-emerald-400 font-bold">
                🟢 {healthyCount} OK
              </span>
              <span className="text-amber-400 font-bold">
                🟡 {degradedCount} Deg
              </span>
              <span className="text-rose-400 font-bold">
                🟣 {driftCount} Drift
              </span>
              {criticalCount > 0 && (
                <span className="text-red-400 font-bold animate-pulse">
                  🔴 {criticalCount} Crit
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAddNodeModal(true)}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-cyan-400" />
              <span>Add Node</span>
            </button>

            <button
              type="button"
              onClick={handleResetTopology}
              disabled={isRefreshing}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-slate-300 inline-flex items-center gap-1 cursor-pointer"
              title="Reset to canonical 16-node topology"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            <button
              type="button"
              onClick={() => setLang((l) => (l === "en" ? "bn" : "en"))}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-cyan-300 cursor-pointer"
            >
              {lang === "en" ? "বাংলা" : "EN"}
            </button>

            <button
              type="button"
              onClick={() => fetchGraphState(true)}
              disabled={isRefreshing}
              className="px-3.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-lg shadow-cyan-950/60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              <span>
                {lang === "en" ? "Probe Live MCP" : "লাইভ এমসিপি প্রোব"}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
        {/* 4 Clickable Federation Quota & SHA Parity Cards */}
        <section
          aria-label="Federation Quota & Parity Gauges"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          {quotaMetrics.map((qm) => {
            const pct = Math.min(
              100,
              Math.round((qm.used / Math.max(1, qm.limit)) * 100)
            );
            const barColor =
              qm.tone === "rose"
                ? "bg-rose-500"
                : qm.tone === "amber"
                  ? "bg-amber-500"
                  : "bg-emerald-500";
            const textColor =
              qm.tone === "rose"
                ? "text-rose-400"
                : qm.tone === "amber"
                  ? "text-amber-400"
                  : "text-emerald-400";

            return (
              <button
                key={qm.id}
                type="button"
                onClick={() => handleSelectNode(qm.nodeId)}
                className="text-left p-3.5 rounded-2xl border border-slate-800/90 bg-slate-950/85 hover:border-cyan-500/50 transition-all cursor-pointer space-y-2 shadow-lg"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 font-medium truncate">
                    {qm.label}
                  </span>
                  <span className={`font-mono font-bold ${textColor}`}>
                    {qm.used} / {qm.limit} {qm.unit}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
                  <div
                    style={{ width: `${Math.max(6, pct)}%` }}
                    className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                  <span>Click to inspect node: {qm.nodeId}</span>
                  <span>{pct}%</span>
                </div>
              </button>
            );
          })}
        </section>

        {/* Active Incident Attention Strip (Click any alert to inspect node or execute immediate fix) */}
        {openAlerts.length > 0 && (
          <section
            aria-label="Active Operational Incidents"
            className="rounded-2xl border border-rose-500/40 bg-rose-950/20 px-4 py-3 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-rose-300">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>
                  {lang === "en"
                    ? `Needs Admin Attention (${openAlerts.length} Live Findings from MCP Tower)`
                    : `অ্যাডমিন মনোযোগ প্রয়োজন (${openAlerts.length}টি লাইভ ফাইন্ডিং)`}
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Click any finding to highlight node & open diagnostic drawer, or click Fix Now
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {openAlerts.map((al) => (
                <div
                  key={al.id}
                  onClick={() => handleSelectNode(al.nodeId)}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                    selectedNodeId === al.nodeId
                      ? "bg-slate-900 border-cyan-500/60"
                      : "bg-slate-950/80 border-slate-800/90 hover:border-rose-500/40"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          al.severity === "critical"
                            ? "bg-rose-500 animate-ping"
                            : "bg-amber-400"
                        }`}
                      />
                      <span className="text-xs font-bold text-white truncate">
                        {al.title}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {al.message}
                    </p>
                  </div>

                  <div
                    className="flex items-center gap-1.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {al.nodeId === "prov-supabase" ? (
                      <button
                        type="button"
                        disabled={isExecutingAction}
                        onClick={() =>
                          handleExecuteAction(
                            "prov-supabase",
                            "HEAL_SUPABASE_POOL",
                            "live"
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Heal Pool
                      </button>
                    ) : al.metric === "sha_drift" ? (
                      <button
                        type="button"
                        disabled={isExecutingAction}
                        onClick={() =>
                          handleExecuteAction(
                            al.nodeId,
                            "SYNC_SHA_DRIFT",
                            "live",
                            { scope: "fleet" }
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Sync SHA
                      </button>
                    ) : al.nodeId === "prov-redis" ? (
                      <button
                        type="button"
                        disabled={isExecutingAction}
                        onClick={() =>
                          handleExecuteAction(
                            "prov-redis",
                            "ROTATE_REDIS_CHAIN",
                            "live"
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Rotate Slot
                      </button>
                    ) : al.nodeId === "agent-telegram" ? (
                      <button
                        type="button"
                        disabled={isExecutingAction}
                        onClick={() =>
                          handleExecuteAction(
                            "agent-telegram",
                            "OPTIMIZE_TELEGRAM_WEBHOOK",
                            "live"
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Optimize Relay
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isExecutingAction}
                        onClick={() =>
                          handleExecuteAction(al.nodeId, "RESTORE_NODE", "live")
                        }
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Primary View Mode Tabs & Graph Filter Toolbar */}
        <section className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-slate-950/90 border border-slate-800/90 rounded-2xl p-3">
          {/* 6 Interactive Graph & Cockpit Modes */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: "tiered",
                  label: "5-Tier Ecosystem Graph",
                  icon: Layers,
                },
                {
                  id: "orbital",
                  label: "Planetary Orbital Graph",
                  icon: Orbit,
                },
                {
                  id: "render-mesh",
                  label: "7-Render Service Mesh",
                  icon: Server,
                },
                {
                  id: "constellation",
                  label: "8-Domain Constellation",
                  icon: Compass,
                },
                {
                  id: "matrix",
                  label: "Codebase & SHA Matrix",
                  icon: Table2,
                },
                {
                  id: "mcp-workbench",
                  label: "MCP JSON-RPC & Audit",
                  icon: Terminal,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/50 shadow-sm"
                      : "text-slate-400 hover:text-slate-200 hover:bg-slate-900"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search & Kind/Status Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search node, path, SHA…"
                className="bg-slate-900 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 w-44 sm:w-52 font-mono"
              />
            </div>

            <select
              aria-label="Filter by node kind"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-200"
            >
              <option value="all">All Node Kinds (16)</option>
              <option value="tower">🗼 Control Tower</option>
              <option value="provider">☁️ Cloud Providers</option>
              <option value="service">⚙️ Render Services</option>
              <option value="repo">📦 GitHub Repos</option>
              <option value="frontend">🌐 Client Frontends</option>
              <option value="agent">🤖 Autonomous Agents</option>
            </select>

            <select
              aria-label="Filter by node status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-200"
            >
              <option value="all">All Statuses</option>
              <option value="issues">⚠️ Degraded / Drift / Critical</option>
              <option value="healthy">🟢 Healthy Only</option>
              <option value="drift">🟣 SHA Drift Only</option>
            </select>
          </div>
        </section>

        {/* Main 2-Column Interactive Workspace: Graph Canvas (Left) + Clickable Node Action Drawer (Right) */}
        <section className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_410px] gap-4 items-start">
          {/* Left Column: Active Graph / Constellation / Matrix / MCP Workbench */}
          <div className="min-w-0">
            {isLoading ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-950/90 h-[560px] flex flex-col items-center justify-center gap-3 text-slate-400 font-mono text-sm">
                <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
                <span>
                  Hydrating SupremeAI Federation Graph from MCP Tower…
                </span>
              </div>
            ) : activeTab === "orbital" ||
              activeTab === "tiered" ||
              activeTab === "render-mesh" ? (
              <InteractiveGraphCanvas
                nodes={nodes}
                edges={edges}
                layoutMode={activeTab as GraphLayoutMode}
                selectedNodeId={selectedNodeId}
                selectedEdgeId={selectedEdgeId}
                searchQuery={searchQuery}
                kindFilter={kindFilter}
                statusFilter={statusFilter}
                onSelectNode={handleSelectNode}
                onSelectEdge={handleSelectEdge}
                onMoveNodePosition={handleMoveNodePosition}
                onQuickAction={(nodeId, actionType, payload) =>
                  handleExecuteAction(nodeId, actionType, "live", payload)
                }
              />
            ) : (
              <WholeProjectConstellationView
                activeSubTab={activeTab}
                nodes={nodes}
                actionsLog={actionsLog}
                latestSnapshot={latestSnapshot}
                selectedNodeId={selectedNodeId}
                isExecutingAction={isExecutingAction}
                onSelectNode={handleSelectNode}
                onExecuteAction={handleExecuteAction}
              />
            )}
          </div>

          {/* Right Column: Persistent Clickable Node & Edge Action Inspector Drawer */}
          <div className="w-full xl:sticky xl:top-20">
            <NodeActionInspectorDrawer
              selectedNode={selectedNode}
              selectedEdge={selectedEdge}
              allNodes={nodes}
              allEdges={edges}
              nodeAlerts={selectedNodeAlerts}
              isExecutingAction={isExecutingAction}
              lastActionResult={lastActionResult}
              onClose={() => {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
              }}
              onSelectNode={handleSelectNode}
              onExecuteAction={handleExecuteAction}
            />
          </div>
        </section>
      </main>

      {/* Add Custom Node Modal */}
      {showAddNodeModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-950 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-bold text-white">
                  Add Node to SupremeAI Federation Graph
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddNodeModal(false)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddCustomNode} className="space-y-3 text-xs">
              <div>
                <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                  Node Display Name
                </label>
                <input
                  type="text"
                  required
                  value={newNodeLabel}
                  onChange={(e) => setNewNodeLabel(e.target.value)}
                  placeholder="e.g. Bangla Voice TTS Worker"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                    Node Kind
                  </label>
                  <select
                    value={newNodeKind}
                    onChange={(e) => setNewNodeKind(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  >
                    <option value="service">Render Service</option>
                    <option value="provider">Cloud Provider</option>
                    <option value="agent">Autonomous Agent</option>
                    <option value="frontend">Client Surface</option>
                    <option value="repo">GitHub Repo</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                    Platform
                  </label>
                  <select
                    value={newNodePlatform}
                    onChange={(e) => setNewNodePlatform(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  >
                    <option value="Render">Render</option>
                    <option value="Cloudflare">Cloudflare</option>
                    <option value="Kaggle">Kaggle</option>
                    <option value="Supabase">Supabase</option>
                    <option value="Upstash">Upstash</option>
                    <option value="GitHub">GitHub</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                    Codebase Path
                  </label>
                  <input
                    type="text"
                    value={newNodePath}
                    onChange={(e) => setNewNodePath(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                    Connect Upstream To
                  </label>
                  <select
                    value={newNodeConnectTo}
                    onChange={(e) => setNewNodeConnectTo(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  >
                    {nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddNodeModal(false)}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isExecutingAction}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Add Node to Graph</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
