"use client";

import React, { useState } from "react";
import {
  X,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  CheckCircle2,
  GitCommit,
  ExternalLink,
  Copy,
  Check,
  Zap,
  ArrowRight,
  SlidersHorizontal,
  Activity,
  Terminal,
  Database,
  FolderGit2,
  AlertTriangle,
} from "lucide-react";
import {
  AdminGraphNode,
  AdminGraphEdge,
  AdminIncidentAlert,
  STATUS_META,
  KIND_META,
} from "./graphTypes";

interface NodeActionInspectorDrawerProps {
  selectedNode: AdminGraphNode | null;
  selectedEdge: AdminGraphEdge | null;
  allNodes: AdminGraphNode[];
  allEdges: AdminGraphEdge[];
  nodeAlerts: AdminIncidentAlert[];
  isExecutingAction: boolean;
  lastActionResult: {
    summary: string;
    dryRun?: boolean;
    evidence?: Record<string, unknown>;
  } | null;
  onClose: () => void;
  onSelectNode: (nodeId: string) => void;
  onExecuteAction: (
    nodeId: string,
    actionType: string,
    mode: "live" | "dry-run",
    payload?: Record<string, unknown>
  ) => Promise<void>;
}

const SparklineChart: React.FC<{ values: number[]; color: string }> = ({
  values,
  color,
}) => {
  if (!values || values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values, min + 1);
  const span = Math.max(1, max - min);
  const w = 310;
  const h = 44;
  const pts = values
    .map((v, idx) => {
      const x = (idx / (values.length - 1)) * w;
      const y = h - 5 - ((v - min) / span) * (h - 10);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-950/90 p-3">
      <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">
        <span>Real-Time Latency Trend</span>
        <span className="text-slate-300">
          min {min}ms · max {max}ms · now {values[values.length - 1]}ms
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-11 overflow-visible">
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pts}
        />
      </svg>
    </div>
  );
};

export const NodeActionInspectorDrawer: React.FC<
  NodeActionInspectorDrawerProps
> = ({
  selectedNode,
  selectedEdge,
  allNodes,
  allEdges,
  nodeAlerts,
  isExecutingAction,
  lastActionResult,
  onClose,
  onSelectNode,
  onExecuteAction,
}) => {
  const [executionMode, setExecutionMode] = useState<"live" | "dry-run">(
    "live"
  );
  const [mcpToolName, setMcpToolName] = useState("status");
  const [copied, setCopied] = useState(false);

  if (!selectedNode && !selectedEdge) {
    return (
      <div className="rounded-2xl border border-slate-800/90 bg-slate-950/85 p-5 text-slate-300 flex flex-col justify-between h-full min-h-[540px]">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-mono">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Interactive Inspector Ready</span>
          </div>
          <h3 className="text-base font-bold text-white">
            Click Any Node or Edge on the Graph
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Select any of the 16 SupremeAI Federation nodes or 25 dependency
            links on the graph canvas to inspect real-time MCP Tower telemetry,
            verify SHA commit parity, trace failure blast radius, and execute
            live operational actions.
          </p>

          <div className="space-y-2 pt-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Priority Nodes Needing Attention
            </div>
            {allNodes
              .filter((n) => n.status !== "healthy")
              .map((n) => (
                <button
                  key={`attn-${n.id}`}
                  type="button"
                  onClick={() => onSelectNode(n.id)}
                  className="w-full text-left p-3 rounded-xl border border-slate-800 hover:border-cyan-500/50 bg-slate-900/70 hover:bg-slate-900 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-lg">{n.icon}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {n.label}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        {n.subtitle}
                      </div>
                    </div>
                  </div>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold shrink-0"
                    style={{
                      backgroundColor: STATUS_META[n.status]?.bg,
                      color: STATUS_META[n.status]?.color,
                      border: `1px solid ${STATUS_META[n.status]?.border}`,
                    }}
                  >
                    {STATUS_META[n.status]?.label || n.status}
                  </span>
                </button>
              ))}
          </div>
        </div>

        <div className="text-[11px] font-mono text-slate-500 border-t border-slate-800/80 pt-3">
          Connected to MCP Tower: supremeai-mcp-tower-live.onrender.com/mcp
        </div>
      </div>
    );
  }

  // Edge Inspector Mode
  if (selectedEdge && !selectedNode) {
    const srcNode = allNodes.find((n) => n.id === selectedEdge.source);
    const tgtNode = allNodes.find((n) => n.id === selectedEdge.target);

    return (
      <div
        data-testid="edge-inspector-drawer"
        className="rounded-2xl border border-slate-800/90 bg-slate-950/95 p-5 text-slate-200 flex flex-col justify-between space-y-5 shadow-2xl"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between border-b border-slate-800 pb-3">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-400 block">
                Dependency Link Inspector
              </span>
              <h3 className="text-base font-bold text-white mt-0.5">
                {selectedEdge.label || selectedEdge.id}
              </h3>
              <p className="text-xs font-mono text-slate-400 mt-0.5">
                {selectedEdge.protocol}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Source -> Target Cards */}
          <div className="grid grid-cols-1 gap-2">
            {srcNode && (
              <button
                type="button"
                onClick={() => onSelectNode(srcNode.id)}
                className="p-3 rounded-xl border border-slate-800 bg-slate-900/80 hover:border-cyan-500/50 text-left flex items-center justify-between cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <span>{srcNode.icon}</span>
                  <div>
                    <div className="text-[10px] font-mono text-slate-400">
                      SOURCE NODE
                    </div>
                    <div className="text-xs font-bold text-white">
                      {srcNode.label}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />
              </button>
            )}
            {tgtNode && (
              <button
                type="button"
                onClick={() => onSelectNode(tgtNode.id)}
                className="p-3 rounded-xl border border-slate-800 bg-slate-900/80 hover:border-cyan-500/50 text-left flex items-center justify-between cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <span>{tgtNode.icon}</span>
                  <div>
                    <div className="text-[10px] font-mono text-slate-400">
                      TARGET NODE
                    </div>
                    <div className="text-xs font-bold text-white">
                      {tgtNode.label}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 font-mono text-xs">
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] text-slate-400 block">Status</span>
              <span className="font-bold text-white uppercase">
                {selectedEdge.status}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] text-slate-400 block">Traffic</span>
              <span className="font-bold text-cyan-400">
                {selectedEdge.rpm} RPM
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] text-slate-400 block">Latency</span>
              <span className="font-bold text-emerald-400">
                {selectedEdge.latencyMs}ms
              </span>
            </div>
          </div>

          {/* Edge Traffic Control Actions */}
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
              Take Link Traffic Action
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(["active", "rerouted", "blocked"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={isExecutingAction}
                  onClick={() =>
                    onExecuteAction(
                      selectedEdge.source,
                      "TOGGLE_EDGE",
                      executionMode,
                      { edgeId: selectedEdge.id, nextStatus: st }
                    )
                  }
                  className={`py-2 px-2.5 rounded-xl border text-xs font-mono font-semibold capitalize cursor-pointer transition-colors ${
                    selectedEdge.status === st
                      ? "bg-cyan-500/20 border-cyan-500 text-cyan-300"
                      : "bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const node = selectedNode!;
  const statusInfo = STATUS_META[node.status] || STATUS_META.healthy;
  const kindInfo = KIND_META[node.kind] || KIND_META.service;
  const meta = (node.metadata || {}) as Record<string, unknown>;
  const sparkline = Array.isArray(meta.sparkline)
    ? (meta.sparkline as number[])
    : [node.latencyMs, node.latencyMs];
  const hasShaDrift =
    Boolean(node.deployedSha) &&
    Boolean(node.intendedSha) &&
    node.deployedSha !== node.intendedSha;

  const connectedEdges = allEdges.filter(
    (e) => e.source === node.id || e.target === node.id
  );

  // Provider-specific metadata
  const redisChain = Array.isArray(meta.chainStatus)
    ? (meta.chainStatus as Array<{
        label: string;
        isActivePrimary: boolean;
        cooldownUntil: string | null;
        estimatedCommands: number;
        limit: number;
      }>)
    : null;

  const qdrantCollections = Array.isArray(meta.collections)
    ? (meta.collections as Array<{
        name: string;
        vectors: number;
        dim: number;
        status: string;
      }>)
    : null;

  const handleCopyDiagnostics = () => {
    const bundle = JSON.stringify(
      {
        id: node.id,
        label: node.label,
        platform: node.platform,
        status: node.status,
        latencyMs: node.latencyMs,
        deployedSha: node.deployedSha,
        intendedSha: node.intendedSha,
        endpointUrl: node.endpointUrl,
        blastRadius: node.blastRadius,
        metadata: node.metadata,
      },
      null,
      2
    );
    void navigator.clipboard?.writeText(bundle);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      data-testid="node-action-inspector-drawer"
      className="rounded-2xl border border-slate-800/90 bg-slate-950/95 p-5 text-slate-100 shadow-2xl flex flex-col justify-between space-y-4 max-h-[760px] overflow-y-auto"
    >
      <div className="space-y-4">
        {/* Top Node Identity Header */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-800/90 pb-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <span className="text-2xl p-2 rounded-xl bg-slate-900 border border-slate-800 shrink-0">
              {node.icon}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md font-semibold"
                  style={{
                    backgroundColor: `${kindInfo.accent}20`,
                    color: kindInfo.accent,
                  }}
                >
                  {kindInfo.label}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-cyan-300">
                  {node.platform}
                </span>
              </div>
              <h3 className="text-base font-bold text-white mt-1 truncate">
                {node.label}
              </h3>
              <p className="text-xs font-mono text-slate-400 truncate">
                {node.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleCopyDiagnostics}
              title="Copy JSON diagnostic bundle"
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close inspector"
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Status & Latency Banner */}
        <div
          className="p-3.5 rounded-xl border flex items-center justify-between gap-3"
          style={{
            backgroundColor: statusInfo.bg,
            borderColor: statusInfo.border,
          }}
        >
          <div>
            <span className="text-[10px] font-mono uppercase tracking-wider block text-slate-300">
              Live Telemetry State
            </span>
            <div className="flex items-center gap-2 mt-0.5">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: statusInfo.color }}
              />
              <span
                className="text-sm font-bold"
                style={{ color: statusInfo.color }}
              >
                {statusInfo.label}
              </span>
              {node.consecutiveFailures > 0 && (
                <span className="text-[11px] font-mono text-rose-300">
                  ({node.consecutiveFailures} failures)
                </span>
              )}
            </div>
          </div>

          <div className="text-right font-mono">
            <div className="text-sm font-bold text-white">
              {node.latencyMs}ms
            </div>
            <div className="text-[10px] text-slate-300">
              Port {node.port}
            </div>
          </div>
        </div>

        {/* Last Action Execution Feedback Banner */}
        {lastActionResult && (
          <div
            data-testid="inspector-action-feedback"
            className={`p-3 rounded-xl border text-xs font-mono ${
              lastActionResult.dryRun
                ? "bg-amber-950/50 border-amber-500/40 text-amber-200"
                : "bg-emerald-950/50 border-emerald-500/40 text-emerald-200"
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold mb-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {lastActionResult.dryRun
                  ? "Dry-Run Safety Preview Validated"
                  : "Live Action Executed & Persisted"}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed">
              {lastActionResult.summary}
            </p>
          </div>
        )}

        {/* Sparkline Latency Trend */}
        <SparklineChart values={sparkline} color={statusInfo.color} />

        {/* SHA Drift Warning & One-Click Parity Action */}
        {hasShaDrift && (
          <div className="p-3.5 rounded-xl border border-rose-500/50 bg-rose-950/40 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-300">
                <GitCommit className="w-4 h-4" />
                <span>SHA Commit Drift Detected</span>
              </span>
              <span className="text-[11px] font-mono text-rose-200">
                {node.deployedSha} ≠ {node.intendedSha}
              </span>
            </div>
            <p className="text-[11px] text-rose-200/90 leading-relaxed">
              Service is running commit{" "}
              <code className="font-mono font-bold">{node.deployedSha}</code>{" "}
              while <code className="font-mono">Supremeai-bd/supremeai</code>{" "}
              HEAD is at{" "}
              <code className="font-mono font-bold">{node.intendedSha}</code>.
            </p>
            <button
              type="button"
              disabled={isExecutingAction}
              onClick={() =>
                onExecuteAction(node.id, "SYNC_SHA_DRIFT", executionMode, {
                  scope: "single",
                })
              }
              className="w-full py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-lg transition-colors"
            >
              <GitCommit className="w-3.5 h-3.5" />
              <span>
                Fast-Forward {node.label} to SHA {node.intendedSha}
              </span>
            </button>
          </div>
        )}

        {/* Active Incident Alerts for this Node */}
        {nodeAlerts.length > 0 && (
          <div className="space-y-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-rose-400 block">
              Open Node Incidents ({nodeAlerts.length})
            </span>
            {nodeAlerts.map((al) => (
              <div
                key={al.id}
                className="p-3 rounded-xl border border-amber-500/40 bg-amber-950/30 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold text-amber-200">{al.title}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 uppercase">
                    {al.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">{al.message}</p>
                {al.status !== "resolved" && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isExecutingAction}
                      onClick={() =>
                        onExecuteAction(node.id, "ACK_ALERT", executionMode, {
                          alertId: al.id,
                        })
                      }
                      className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-200 cursor-pointer"
                    >
                      Acknowledge
                    </button>
                    <button
                      type="button"
                      disabled={isExecutingAction}
                      onClick={() =>
                        onExecuteAction(
                          node.id,
                          "RESOLVE_ALERT",
                          executionMode,
                          { alertId: al.id }
                        )
                      }
                      className="px-2.5 py-1 rounded-md bg-emerald-600/30 hover:bg-emerald-600/50 border border-emerald-500/40 text-[11px] font-mono text-emerald-200 cursor-pointer"
                    >
                      Mark Resolved
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Special Sub-Panel: Upstash Redis 6-Account Chain */}
        {node.id === "prov-redis" && redisChain && (
          <div className="p-3.5 rounded-xl border border-cyan-500/30 bg-slate-900/90 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono font-bold text-cyan-300 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5" />
                <span>Upstash Multi-Account Chain (Click to Promote)</span>
              </span>
              <span className="text-[10px] font-mono text-emerald-400">
                Active: {String(meta.activePrimary || "secondary")}
              </span>
            </div>
            <div className="space-y-1.5">
              {redisChain.map((slot) => {
                const pct = Math.min(
                  100,
                  Math.round((slot.estimatedCommands / slot.limit) * 100)
                );
                return (
                  <button
                    key={slot.label}
                    type="button"
                    disabled={isExecutingAction}
                    onClick={() =>
                      onExecuteAction(
                        "prov-redis",
                        "ROTATE_REDIS_CHAIN",
                        executionMode,
                        { targetSlot: slot.label }
                      )
                    }
                    className={`w-full text-left p-2 rounded-lg border transition-colors cursor-pointer ${
                      slot.isActivePrimary
                        ? "border-emerald-500/60 bg-emerald-950/30"
                        : "border-slate-800 bg-slate-950/70 hover:border-cyan-500/40"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="font-bold text-white capitalize flex items-center gap-1.5">
                        <span>{slot.label}</span>
                        {slot.isActivePrimary && (
                          <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 text-[9px]">
                            ACTIVE PRIMARY
                          </span>
                        )}
                        {slot.cooldownUntil && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[9px]">
                            COOLDOWN
                          </span>
                        )}
                      </span>
                      <span className="text-slate-400">
                        {slot.estimatedCommands.toLocaleString()} /{" "}
                        {(slot.limit / 1000).toFixed(0)}k ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-800 mt-1 overflow-hidden">
                      <div
                        style={{ width: `${Math.max(3, pct)}%` }}
                        className={`h-full rounded-full ${
                          pct >= 90
                            ? "bg-amber-400"
                            : slot.isActivePrimary
                              ? "bg-emerald-400"
                              : "bg-cyan-400"
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Special Sub-Panel: Qdrant Vector Collections */}
        {qdrantCollections && (
          <div className="p-3.5 rounded-xl border border-violet-500/30 bg-slate-900/90 space-y-2">
            <span className="text-[11px] font-mono font-bold text-violet-300 block">
              Qdrant Vector Collections (Semantic & AST Index)
            </span>
            <div className="space-y-1.5">
              {qdrantCollections.map((col) => (
                <div
                  key={col.name}
                  className="flex items-center justify-between p-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono"
                >
                  <div>
                    <div className="text-white font-semibold">{col.name}</div>
                    <div className="text-[10px] text-slate-400">
                      dim={col.dim} · status={col.status}
                    </div>
                  </div>
                  <span className="text-violet-300 font-bold">
                    {col.vectors.toLocaleString()} vecs
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Special Sub-Panel: Direct MCP Tower Tool Invoker when Tower is Selected */}
        {node.id === "tower-mcp" && (
          <div className="p-3.5 rounded-xl border border-cyan-500/40 bg-slate-900/90 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono font-bold text-cyan-300 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" />
                <span>Live MCP Tower JSON-RPC Tool Runner</span>
              </span>
              <span className="text-[10px] font-mono text-emerald-400">
                Streamable HTTP
              </span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={mcpToolName}
                onChange={(e) => setMcpToolName(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
              >
                <option value="status">status (14 services + 12 providers)</option>
                <option value="system_deep_diagnose">
                  system_deep_diagnose (Release Gate)
                </option>
                <option value="bridge_work_queue">
                  bridge_work_queue (Work Orders)
                </option>
                <option value="memory_learning_stats">
                  memory_learning_stats (3-Tier Memory)
                </option>
                <option value="codebase_graph_query">
                  codebase_graph_query (AST Graph)
                </option>
              </select>
              <button
                type="button"
                disabled={isExecutingAction}
                onClick={() =>
                  onExecuteAction("tower-mcp", "INVOKE_MCP_TOOL", executionMode, {
                    toolName: mcpToolName,
                    toolArgs: {},
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold font-mono cursor-pointer shrink-0"
              >
                Run RPC
              </button>
            </div>
          </div>
        )}

        {/* Core Metadata Grid */}
        <div className="space-y-2.5 text-xs">
          <div>
            <span className="text-slate-500 font-mono uppercase text-[10px] block">
              Architectural Role & Capabilities
            </span>
            <p className="text-slate-300 mt-0.5 leading-relaxed">
              {node.roleDescription}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 font-mono">
            <div className="bg-slate-900/90 p-2.5 rounded-xl border border-slate-800">
              <span className="text-slate-500 text-[10px] block">
                Codebase Path
              </span>
              <span className="text-cyan-400 font-semibold text-[11px] flex items-center gap-1 mt-0.5 truncate">
                <FolderGit2 className="w-3 h-3 shrink-0" />
                <span className="truncate">{node.codebasePath}</span>
              </span>
            </div>
            <div className="bg-slate-900/90 p-2.5 rounded-xl border border-slate-800">
              <span className="text-slate-500 text-[10px] block">
                CPU / Memory Load
              </span>
              <span className="text-white font-semibold text-[11px] block mt-0.5">
                {node.cpuPercent}% CPU · {node.memoryMb} MB
              </span>
            </div>
            <div className="bg-slate-900/90 p-2.5 rounded-xl border border-slate-800">
              <span className="text-slate-500 text-[10px] block">
                Deployed SHA
              </span>
              <span
                className={`font-semibold text-[11px] block mt-0.5 ${
                  hasShaDrift ? "text-rose-400" : "text-emerald-400"
                }`}
              >
                {node.deployedSha || "live"}
              </span>
            </div>
            <div className="bg-slate-900/90 p-2.5 rounded-xl border border-slate-800">
              <span className="text-slate-500 text-[10px] block">
                Target HEAD SHA
              </span>
              <span className="text-slate-200 font-semibold text-[11px] block mt-0.5">
                {node.intendedSha || "live"}
              </span>
            </div>
          </div>

          {node.endpointUrl && (
            <div className="bg-slate-900/90 p-2.5 rounded-xl border border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0 font-mono">
                <span className="text-slate-500 text-[10px] block">
                  Live Endpoint URL
                </span>
                <span className="text-slate-200 text-[11px] truncate block">
                  {node.endpointUrl}
                </span>
              </div>
              <a
                href={node.endpointUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-400 shrink-0"
                title="Open live endpoint in new tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          <div>
            <span className="text-slate-500 font-mono uppercase text-[10px] block">
              Failure Blast Radius
            </span>
            <div className="mt-1 p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-200 text-[11px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{node.blastRadius}</span>
            </div>
          </div>
        </div>

        {/* Connected Upstream / Downstream Nodes (Clickable to jump) */}
        <div className="space-y-1.5 pt-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
            Connected Graph Links ({connectedEdges.length}) — Click to Jump
          </span>
          <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
            {connectedEdges.map((edge) => {
              const otherId =
                edge.source === node.id ? edge.target : edge.source;
              const otherNode = allNodes.find((n) => n.id === otherId);
              if (!otherNode) return null;
              const dir = edge.source === node.id ? "OUT →" : "← IN";
              return (
                <button
                  key={edge.id}
                  type="button"
                  onClick={() => onSelectNode(otherNode.id)}
                  className="w-full p-2 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-800/90 flex items-center justify-between text-xs cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-mono text-cyan-400 shrink-0">
                      {dir}
                    </span>
                    <span>{otherNode.icon}</span>
                    <span className="font-semibold text-white truncate">
                      {otherNode.label}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {edge.label} · {edge.rpm}rpm
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Action Execution Suite with Live vs Dry-Run Safety Gate */}
      <div className="pt-3.5 border-t border-slate-800 space-y-2.5">
        {/* Safety Execution Mode Switcher */}
        <div className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-xl p-1.5 text-xs">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 pl-1.5">
            Safety Gate Mode:
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setExecutionMode("live")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                executionMode === "live"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              ⚡ Live Execute
            </button>
            <button
              type="button"
              onClick={() => setExecutionMode("dry-run")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                executionMode === "dry-run"
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              🛡️ Dry-Run Preview
            </button>
          </div>
        </div>

        {/* Node-Specific Primary Remedial Action */}
        {node.id === "prov-supabase" && (
          <button
            type="button"
            disabled={isExecutingAction}
            onClick={() =>
              onExecuteAction(
                "prov-supabase",
                "HEAL_SUPABASE_POOL",
                executionMode
              )
            }
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-colors"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>
              Recycle Supabase PgBouncer Pool & Clear 147 Failures
            </span>
          </button>
        )}

        {node.id === "prov-redis" && (
          <button
            type="button"
            disabled={isExecutingAction}
            onClick={() =>
              onExecuteAction(
                "prov-redis",
                "ROTATE_REDIS_CHAIN",
                executionMode
              )
            }
            className="w-full py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-colors"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Rotate Active Upstash Account Slot</span>
          </button>
        )}

        {node.id === "agent-telegram" && (
          <button
            type="button"
            disabled={isExecutingAction}
            onClick={() =>
              onExecuteAction(
                "agent-telegram",
                "OPTIMIZE_TELEGRAM_WEBHOOK",
                executionMode
              )
            }
            className="w-full py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg transition-colors"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Switch Webhook to Cloudflare Priority-1 Relay</span>
          </button>
        )}

        {/* Standard Node Operational Actions Grid */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isExecutingAction}
            onClick={() =>
              onExecuteAction(node.id, "PROBE_NODE", executionMode)
            }
            className="py-2.5 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-md transition-colors disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                isExecutingAction ? "animate-spin" : ""
              }`}
            />
            <span>Probe Node Now</span>
          </button>

          <button
            type="button"
            disabled={isExecutingAction}
            onClick={() =>
              onExecuteAction(node.id, "REBOOT_SERVICE", executionMode)
            }
            className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Rolling Reboot</span>
          </button>
        </div>

        {/* Circuit Breaker / Fault Simulation Toggle */}
        <button
          type="button"
          disabled={isExecutingAction}
          onClick={() =>
            onExecuteAction(
              node.id,
              node.status === "critical" ? "RESTORE_NODE" : "ISOLATE_CIRCUIT",
              executionMode
            )
          }
          className={`w-full py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            node.status === "critical"
              ? "bg-emerald-950/60 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/60"
              : "bg-red-950/40 border-red-500/35 text-red-300 hover:bg-red-950/70"
          }`}
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>
            {node.status === "critical"
              ? "Restore Circuit & Clear Outage State"
              : "Open Circuit Breaker / Simulate Outage"}
          </span>
        </button>
      </div>
    </div>
  );
};
