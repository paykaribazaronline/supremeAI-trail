"use client";

import React, { useState } from "react";
import {
  Terminal,
  FolderGit2,
  CheckCircle2,
  AlertTriangle,
  Play,
  ExternalLink,
  Clock,
  Activity,
  ShieldCheck,
  Cpu,
  Users,
} from "lucide-react";
import {
  AdminGraphNode,
  AdminActionLogItem,
  McpSnapshotRecord,
  STATUS_META,
} from "./graphTypes";

interface WholeProjectConstellationViewProps {
  activeSubTab: "constellation" | "matrix" | "mcp-workbench";
  nodes: AdminGraphNode[];
  actionsLog: AdminActionLogItem[];
  latestSnapshot: McpSnapshotRecord | null;
  selectedNodeId: string | null;
  isExecutingAction: boolean;
  onSelectNode: (nodeId: string) => void;
  onExecuteAction: (
    nodeId: string,
    actionType: string,
    mode: "live" | "dry-run",
    payload?: Record<string, unknown>
  ) => Promise<void>;
}

const EIGHT_DOMAINS = [
  {
    id: "services",
    label: "Services & Health",
    pillar: "Monitor",
    headline: "14 MCP Services · 7 Render Nodes",
    mappedNodeId: "tower-mcp",
    subTabs: ["Service Health", "MCP Tower", "Topology Map", "Alerts"],
  },
  {
    id: "ai",
    label: "AI & LLM Routing",
    pillar: "Manage",
    headline: "Multi-Key AI Squad · Infisical 369 Secrets",
    mappedNodeId: "svc-api",
    subTabs: ["Provider Keys & Vault", "Routing & Pricing", "Usage Limits"],
  },
  {
    id: "agents",
    label: "Agents, Queue & Memory",
    pillar: "Manage",
    headline: "Async Worker · 3-Tier Brain · Qdrant AST",
    mappedNodeId: "svc-brain",
    subTabs: [
      "Task Queue",
      "Agent Swarm",
      "External Bridge",
      "Memory & AST Graph",
      "Kaggle GPU Fleet",
    ],
  },
  {
    id: "deploy",
    label: "Deploy, CI & Schema",
    pillar: "Protect & Ship",
    headline: "2 GitHub Repos · Supabase 154 Tables",
    mappedNodeId: "repo-core",
    subTabs: [
      "GitHub CI/CD",
      "Release Gate",
      "Database Schema",
      "Nightly Backups",
    ],
  },
  {
    id: "security",
    label: "Security & HITL Gates",
    pillar: "Protect & Ship",
    headline: "7 PR Landing Guards · Telegram HITL Bot",
    mappedNodeId: "agent-pr-guard",
    subTabs: ["Threats & Firewall", "HITL Policies", "Audit & Tower Radar"],
  },
  {
    id: "users",
    label: "Users, Team & MRR",
    pillar: "Manage",
    headline: "Studio Web · Tauri Desktop & Android APK",
    mappedNodeId: "fe-studio",
    subTabs: ["Customers & MRR", "Team & RBAC", "Active Sessions", "Packages"],
  },
  {
    id: "logs",
    label: "Unified Event Logs",
    pillar: "Monitor",
    headline: "Cross-Service Audit & Upstash 6-Acct Chain",
    mappedNodeId: "prov-redis",
    subTabs: ["Unified Stream", "Redis Failover Chain", "Telegram Dispatch"],
  },
  {
    id: "settings",
    label: "Platform & Secrets",
    pillar: "Configure",
    headline: "Cloudflare 5-Acct Pool · E2EE Vault",
    mappedNodeId: "prov-infisical",
    subTabs: ["Platform Settings", "Feature Flags", "Infisical Sync"],
  },
];

export const WholeProjectConstellationView: React.FC<
  WholeProjectConstellationViewProps
> = ({
  activeSubTab,
  nodes,
  actionsLog,
  latestSnapshot,
  selectedNodeId,
  isExecutingAction,
  onSelectNode,
  onExecuteAction,
}) => {
  const [selectedDomainId, setSelectedDomainId] = useState<string>("services");
  const [toolName, setToolName] = useState<string>("status");
  const [toolArgsJson, setToolArgsJson] = useState<string>("{}");
  const [jsonError, setJsonError] = useState<string | null>(null);

  const healthyCount = nodes.filter((n) => n.status === "healthy").length;
  const overallScore =
    nodes.length > 0 ? Math.round((healthyCount / nodes.length) * 100) : 92;

  if (activeSubTab === "matrix") {
    return (
      <div className="rounded-2xl border border-slate-800/90 bg-slate-950/90 overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">
              Complete SupremeAI Codebase & Blast-Radius Matrix (16 Nodes)
            </h3>
            <p className="text-xs text-slate-400">
              Click any row to open the right-hand Node Action Inspector Drawer
              and execute live probes, SHA syncs, or failovers.
            </p>
          </div>
          <span className="text-xs font-mono text-cyan-400">
            Supremeai-bd/supremeai + supremeai-public
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-900/90 text-slate-400 font-mono uppercase tracking-wider border-b border-slate-800 text-[11px]">
              <tr>
                <th className="px-4 py-3">Node / Service</th>
                <th className="px-4 py-3">Platform</th>
                <th className="px-4 py-3">Codebase Domain</th>
                <th className="px-4 py-3">SHA Parity</th>
                <th className="px-4 py-3">Latency</th>
                <th className="px-4 py-3">Blast Radius</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Quick Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {nodes.map((n) => {
                const st = STATUS_META[n.status] || STATUS_META.healthy;
                const isDrift =
                  n.deployedSha &&
                  n.intendedSha &&
                  n.deployedSha !== n.intendedSha;
                const isSelected = selectedNodeId === n.id;

                return (
                  <tr
                    key={n.id}
                    onClick={() => onSelectNode(n.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-cyan-500/10"
                        : "hover:bg-slate-900/70"
                    }`}
                  >
                    <td className="px-4 py-3 font-sans font-bold text-white flex items-center gap-2">
                      <span className="text-base">{n.icon}</span>
                      <div>
                        <div>{n.label}</div>
                        <div className="text-[10px] font-mono text-slate-400 font-normal">
                          {n.endpointUrl || n.subtitle}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 text-[11px]">
                        {n.platform}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-cyan-400">
                      <span className="inline-flex items-center gap-1">
                        <FolderGit2 className="w-3.5 h-3.5 text-slate-500" />
                        {n.codebasePath}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {isDrift ? (
                        <span className="text-rose-400 font-bold">
                          {n.deployedSha} ≠ {n.intendedSha}
                        </span>
                      ) : (
                        <span className="text-emerald-400">
                          {n.deployedSha || "aligned"}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-200 font-bold">
                      {n.latencyMs}ms
                    </td>
                    <td className="px-4 py-3 font-sans text-[11px] text-slate-400 max-w-xs truncate">
                      {n.blastRadius}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{
                          backgroundColor: st.bg,
                          color: st.color,
                          border: `1px solid ${st.border}`,
                        }}
                      >
                        {st.label}
                      </span>
                    </td>
                    <td
                      className="px-4 py-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isDrift ? (
                        <button
                          type="button"
                          onClick={() =>
                            onExecuteAction(n.id, "SYNC_SHA_DRIFT", "live", {
                              scope: "single",
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-sans font-semibold cursor-pointer"
                        >
                          Sync SHA
                        </button>
                      ) : n.id === "prov-supabase" &&
                        n.status !== "healthy" ? (
                        <button
                          type="button"
                          onClick={() =>
                            onExecuteAction(
                              "prov-supabase",
                              "HEAL_SUPABASE_POOL",
                              "live"
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-sans font-semibold cursor-pointer"
                        >
                          Heal Pool
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onExecuteAction(n.id, "PROBE_NODE", "live")
                          }
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-sans font-semibold cursor-pointer"
                        >
                          Probe
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (activeSubTab === "mcp-workbench") {
    const handleInvokeMcp = async (e: React.FormEvent) => {
      e.preventDefault();
      try {
        const parsed = toolArgsJson.trim() ? JSON.parse(toolArgsJson) : {};
        setJsonError(null);
        await onExecuteAction("tower-mcp", "INVOKE_MCP_TOOL", "live", {
          toolName,
          toolArgs: parsed,
        });
      } catch (err) {
        setJsonError(
          err instanceof Error ? err.message : "Invalid JSON arguments"
        );
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: Live MCP Tower JSON-RPC Console & Raw Payload */}
        <div className="rounded-2xl border border-slate-800/90 bg-slate-950/90 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-bold text-white">
                Live MCP Control Tower JSON-RPC 2.0 Console
              </h3>
            </div>
            <a
              href="https://supremeai-mcp-tower-live.onrender.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-mono text-cyan-400 hover:underline inline-flex items-center gap-1"
            >
              <span>supremeai-mcp-tower-live.onrender.com</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <form onSubmit={handleInvokeMcp} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                  MCP Tool Name
                </label>
                <select
                  value={toolName}
                  onChange={(e) => setToolName(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-white"
                >
                  <option value="status">
                    status — Live 14 Services & 12 Providers
                  </option>
                  <option value="system_deep_diagnose">
                    system_deep_diagnose — Deep Service Diagnose
                  </option>
                  <option value="bridge_work_queue">
                    bridge_work_queue — Bridge Work Orders
                  </option>
                  <option value="memory_learning_stats">
                    memory_learning_stats — 3-Tier Memory Stats
                  </option>
                  <option value="codebase_graph_query">
                    codebase_graph_query — Monorepo AST Query
                  </option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase text-slate-400 block mb-1">
                  JSON Arguments
                </label>
                <input
                  type="text"
                  value={toolArgsJson}
                  onChange={(e) => setToolArgsJson(e.target.value)}
                  placeholder='{"scope":"all"}'
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-white"
                />
              </div>
            </div>
            {jsonError && (
              <div className="text-xs text-rose-400 font-mono">{jsonError}</div>
            )}
            <button
              type="submit"
              disabled={isExecutingAction}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold font-mono inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>
                Invoke Live tools/call on MCP Tower (/agents/federated_bridge_agent/mcp)
              </span>
            </button>
          </form>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>Latest Raw MCP Tower Snapshot</span>
              <span>
                Sweeps: {latestSnapshot?.sweepCompletions ?? 147} · Version:{" "}
                {latestSnapshot?.towerVersion ?? "1.0.1"}
              </span>
            </div>
            <pre className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-[11px] font-mono text-cyan-200 max-h-80 overflow-auto">
              {JSON.stringify(
                latestSnapshot?.rawTowerPayload || {
                  server: "supremeai-control-tower",
                  status: "healthy",
                },
                null,
                2
              )}
            </pre>
          </div>
        </div>

        {/* Right: Persistent PostgreSQL Admin Action & Audit Trail */}
        <div className="rounded-2xl border border-slate-800/90 bg-slate-950/90 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">
                Admin Graph Action & Audit Ledger ({actionsLog.length})
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              PostgreSQL · admin_actions_log
            </span>
          </div>

          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {actionsLog.map((item) => (
              <div
                key={item.id}
                onClick={() => onSelectNode(item.nodeId)}
                className="p-3 rounded-xl border border-slate-800/90 bg-slate-900/70 hover:border-cyan-500/40 cursor-pointer space-y-1 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-bold">
                      {item.actionType}
                    </span>
                    <span className="text-white font-semibold">
                      {item.nodeLabel}
                    </span>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] uppercase ${
                      item.mode === "dry-run"
                        ? "bg-amber-500/20 text-amber-300"
                        : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {item.mode}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {item.summary}
                </p>
                <div className="text-[10px] font-mono text-slate-500 flex items-center justify-between">
                  <span>Actor: {item.actor}</span>
                  <span>
                    {new Date(item.createdAt).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Default: 8-Domain Constellation & 4-Pillar Operational Atlas
  const cx = 460;
  const cy = 205;
  const rx = 315;
  const ry = 142;

  const domainNodes = EIGHT_DOMAINS.map((dom, idx) => {
    const angle = (idx / EIGHT_DOMAINS.length) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(angle) * rx;
    const y = cy + Math.sin(angle) * ry;
    const linkedNode = nodes.find((n) => n.id === dom.mappedNodeId);
    return {
      ...dom,
      x,
      y,
      status: linkedNode?.status || "healthy",
      latencyMs: linkedNode?.latencyMs || 90,
    };
  });

  const selectedDomain =
    domainNodes.find((d) => d.id === selectedDomainId) || domainNodes[0];

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-950/90 overflow-hidden shadow-2xl space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-bold text-white">
            Whole-Project 8-Domain Constellation & 21-View Operational Atlas
          </h3>
          <p className="text-xs text-slate-400">
            Cloned from SupremeAI Studio Admin Mission Control — click any
            domain node to inspect its mapped live service & sub-views.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-cyan-300">
            Health Score: {overallScore}/100
          </span>
        </div>
      </div>

      {/* Interactive Constellation SVG */}
      <div className="overflow-x-auto">
        <svg
          viewBox="0 0 920 410"
          className="w-full min-w-[680px] h-auto max-h-[400px] select-none mx-auto"
        >
          <ellipse
            cx={cx}
            cy={cy}
            rx={rx}
            ry={ry}
            fill="none"
            stroke="#1e293b"
            strokeDasharray="4 6"
            strokeWidth="1.2"
          />
          <ellipse
            cx={cx}
            cy={cy}
            rx={rx * 0.52}
            ry={ry * 0.52}
            fill="none"
            stroke="#1e293b"
            strokeWidth="1"
          />

          {/* Radial Spokes */}
          {domainNodes.map((dom) => {
            const st = STATUS_META[dom.status] || STATUS_META.healthy;
            const isSel = selectedDomainId === dom.id;
            return (
              <line
                key={`spoke-${dom.id}`}
                x1={cx}
                y1={cy}
                x2={dom.x}
                y2={dom.y}
                stroke={isSel ? "#38bdf8" : st.color}
                strokeWidth={isSel ? 2.6 : 1.5}
                strokeOpacity={isSel ? 0.95 : 0.45}
              />
            );
          })}

          {/* Center SupremeAI Core Hub */}
          <g
            transform={`translate(${cx}, ${cy})`}
            onClick={() => onSelectNode("tower-mcp")}
            className="cursor-pointer"
          >
            <circle
              r="56"
              fill="#0b1324"
              stroke="#38bdf8"
              strokeWidth="3"
            />
            <text
              textAnchor="middle"
              y="-14"
              fill="#94a3b8"
              fontSize="10"
              fontFamily="monospace"
            >
              SupremeAI Core
            </text>
            <text
              textAnchor="middle"
              y="11"
              fill="#ffffff"
              fontSize="22"
              fontWeight="800"
              fontFamily="monospace"
            >
              {overallScore}
            </text>
            <text
              textAnchor="middle"
              y="28"
              fill="#38bdf8"
              fontSize="9.5"
              fontFamily="monospace"
            >
              8 domains · 21 views
            </text>
          </g>

          {/* 8 Clickable Domain Nodes */}
          {domainNodes.map((dom) => {
            const st = STATUS_META[dom.status] || STATUS_META.healthy;
            const isSel = selectedDomainId === dom.id;
            const cardW = 178;
            const cardH = 60;
            return (
              <g
                key={dom.id}
                transform={`translate(${dom.x - cardW / 2}, ${
                  dom.y - cardH / 2
                })`}
                onClick={() => {
                  setSelectedDomainId(dom.id);
                  onSelectNode(dom.mappedNodeId);
                }}
                className="cursor-pointer"
              >
                <rect
                  width={cardW}
                  height={cardH}
                  rx="11"
                  fill={isSel ? "#132242" : "#0b1324"}
                  stroke={isSel ? "#38bdf8" : st.color}
                  strokeWidth={isSel ? 2.4 : 1.4}
                />
                <circle cx="15" cy="20" r="4.5" fill={st.color} />
                <text
                  x="26"
                  y="23"
                  fill="#ffffff"
                  fontSize="11.5"
                  fontWeight="700"
                >
                  {dom.label}
                </text>
                <text
                  x="15"
                  y="42"
                  fill="#94a3b8"
                  fontSize="9.5"
                  fontFamily="monospace"
                >
                  {dom.pillar} · {dom.latencyMs}ms · {dom.subTabs.length} tabs
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Domain Sub-Tab Branch Bar */}
      <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-white flex items-center gap-2">
            <span>{selectedDomain.label}</span>
            <span className="text-slate-500">/</span>
            <span className="text-cyan-400 font-mono font-normal">
              {selectedDomain.headline}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Click any sub-view pill below to inspect its backing node in the
            Action Drawer:
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {selectedDomain.subTabs.map((tabLabel) => (
            <button
              key={tabLabel}
              type="button"
              onClick={() => onSelectNode(selectedDomain.mappedNodeId)}
              className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-cyan-500/15 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-200 hover:text-cyan-300 cursor-pointer transition-colors"
            >
              {tabLabel} →
            </button>
          ))}
        </div>
      </div>

      {/* 4 Primary Pillar Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
        {[
          {
            title: "Infrastructure & Health",
            kicker: "Monitor",
            icon: Activity,
            nodeId: "tower-mcp",
            desc: "14 MCP services, live probes, topology & alerts",
          },
          {
            title: "Users, Team & Revenue",
            kicker: "People & Billing",
            icon: Users,
            nodeId: "fe-studio",
            desc: "Studio Web, Tauri v2 Desktop/APK, RBAC & sessions",
          },
          {
            title: "AI, Providers & Agents",
            kicker: "Intelligence & Ops",
            icon: Cpu,
            nodeId: "svc-brain",
            desc: "LLM Arbiter, 3-Tier Brain, Qdrant AST & Kaggle GPUs",
          },
          {
            title: "Security, Deploy & Vault",
            kicker: "Govern & Ship",
            icon: ShieldCheck,
            nodeId: "prov-supabase",
            desc: "7 PR Guards, Supabase 154 tables & Infisical 369 secrets",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => onSelectNode(card.nodeId)}
              className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/60 hover:border-cyan-500/50 text-left space-y-1.5 cursor-pointer transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-cyan-400">
                  {card.kicker}
                </span>
                <Icon className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="text-xs font-bold text-white">{card.title}</div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {card.desc}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
};
