"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Route,
  Sparkles,
  AlertOctagon,
  GitCommit,
  Activity,
} from "lucide-react";
import {
  AdminGraphNode,
  AdminGraphEdge,
  KIND_META,
  STATUS_META,
  EDGE_KIND_COLORS,
  ORBIT_WORLD,
  ORBIT_CENTER,
  buildPlanetaryLayout,
  edgeCurvePath,
  computeShortestPathBFS,
} from "./graphTypes";

export type GraphLayoutMode = "orbital" | "tiered" | "render-mesh";

interface InteractiveGraphCanvasProps {
  nodes: AdminGraphNode[];
  edges: AdminGraphEdge[];
  layoutMode: GraphLayoutMode;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  searchQuery: string;
  kindFilter: string;
  statusFilter: string;
  onSelectNode: (nodeId: string) => void;
  onSelectEdge: (edgeId: string) => void;
  onMoveNodePosition: (nodeId: string, posX: number, posY: number) => void;
  onQuickAction: (
    nodeId: string,
    actionType: string,
    payload?: Record<string, unknown>
  ) => void;
}

const TIER_BANDS = [
  {
    tier: 1,
    y: 22,
    height: 102,
    label: "TIER 1 · CLIENT EDGE, STUDIO COCKPIT & GITHUB SSOT REPOSITORIES",
    color: "rgba(52, 211, 153, 0.06)",
    border: "rgba(52, 211, 153, 0.22)",
  },
  {
    tier: 2,
    y: 136,
    height: 108,
    label: "TIER 2 · EDGE GATEWAYS, AUTH SHIELD & MCP CONTROL TOWER",
    color: "rgba(56, 189, 248, 0.06)",
    border: "rgba(56, 189, 248, 0.22)",
  },
  {
    tier: 3,
    y: 256,
    height: 112,
    label: "TIER 3 · DECISION CORE, ASYNC WORKER MESH, BRAIN & PLAYWRIGHT SCRAPER",
    color: "rgba(96, 165, 250, 0.06)",
    border: "rgba(96, 165, 250, 0.22)",
  },
  {
    tier: 4,
    y: 380,
    height: 112,
    label: "TIER 4 · KAGGLE GPU ACCELERATOR, QDRANT VECTORS, CI RUNNER & AI AGENTS",
    color: "rgba(244, 114, 182, 0.06)",
    border: "rgba(244, 114, 182, 0.22)",
  },
  {
    tier: 5,
    y: 504,
    height: 114,
    label: "TIER 5 · PERSISTENCE (SUPABASE 154 TABLES), UPSTASH 6-ACCT REDIS & INFISICAL VAULT",
    color: "rgba(167, 139, 250, 0.06)",
    border: "rgba(167, 139, 250, 0.22)",
  },
];

export const InteractiveGraphCanvas: React.FC<InteractiveGraphCanvasProps> = ({
  nodes,
  edges,
  layoutMode,
  selectedNodeId,
  selectedEdgeId,
  searchQuery,
  kindFilter,
  statusFilter,
  onSelectNode,
  onSelectEdge,
  onMoveNodePosition,
  onQuickAction,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [dragCoords, setDragCoords] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  // Shortest-path / Blast-radius path tracer state
  const [pathStartId, setPathStartId] = useState<string>("");
  const [pathEndId, setPathEndId] = useState<string>("");

  const visibleNodes = useMemo(() => {
    return nodes.filter((n) => {
      if (layoutMode === "render-mesh") {
        const isRenderOrCore =
          n.platform === "Render" ||
          n.id === "tower-mcp" ||
          n.id === "repo-core" ||
          n.id === "prov-supabase" ||
          n.id === "prov-redis";
        if (!isRenderOrCore) return false;
      }
      if (kindFilter !== "all" && n.kind !== kindFilter) return false;
      if (statusFilter !== "all") {
        if (
          statusFilter === "issues" &&
          n.status === "healthy"
        ) {
          return false;
        }
        if (
          statusFilter !== "issues" &&
          n.status !== statusFilter
        ) {
          return false;
        }
      }
      return true;
    });
  }, [nodes, layoutMode, kindFilter, statusFilter]);

  const visibleNodeIds = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes]
  );

  const visibleEdges = useMemo(
    () =>
      edges.filter(
        (e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)
      ),
    [edges, visibleNodeIds]
  );

  const orbitalMap = useMemo(
    () => buildPlanetaryLayout(visibleNodes),
    [visibleNodes]
  );

  // Compute coordinates for each node based on layoutMode + local drag overrides
  const positionedNodes = useMemo(() => {
    const map = new Map<
      string,
      AdminGraphNode & { cx: number; cy: number; cardW: number; cardH: number }
    >();
    for (const n of visibleNodes) {
      const override = dragCoords[n.id];
      if (layoutMode === "orbital") {
        const orb = orbitalMap.get(n.id);
        const cx = override ? override.x : orb ? orb.x : ORBIT_CENTER.x;
        const cy = override ? override.y : orb ? orb.y : ORBIT_CENTER.y;
        map.set(n.id, {
          ...n,
          cx,
          cy,
          cardW: n.kind === "tower" ? 168 : 148,
          cardH: n.kind === "tower" ? 72 : 62,
        });
      } else {
        const cardW = 166;
        const cardH = 66;
        const x = override ? override.x : n.posX;
        const y = override ? override.y : n.posY;
        map.set(n.id, {
          ...n,
          cx: x + cardW / 2,
          cy: y + cardH / 2,
          posX: x,
          posY: y,
          cardW,
          cardH,
        });
      }
    }
    return map;
  }, [visibleNodes, layoutMode, orbitalMap, dragCoords]);

  // Shortest Path BFS calculation
  const tracedPath = useMemo(() => {
    if (!pathStartId || !pathEndId) return [];
    return computeShortestPathBFS(nodes, edges, pathStartId, pathEndId);
  }, [nodes, edges, pathStartId, pathEndId]);

  const tracedNodeSet = useMemo(() => new Set(tracedPath), [tracedPath]);
  const tracedEdgeSet = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < tracedPath.length - 1; i++) {
      const a = tracedPath[i];
      const b = tracedPath[i + 1];
      for (const e of edges) {
        if (
          (e.source === a && e.target === b) ||
          (e.source === b && e.target === a)
        ) {
          set.add(e.id);
        }
      }
    }
    return set;
  }, [tracedPath, edges]);

  // Connected neighbor set for the currently selected or hovered node
  const activeFocusId = hoveredNodeId || selectedNodeId;
  const connectedNeighborIds = useMemo(() => {
    const s = new Set<string>();
    if (!activeFocusId) return s;
    s.add(activeFocusId);
    for (const e of visibleEdges) {
      if (e.source === activeFocusId) s.add(e.target);
      if (e.target === activeFocusId) s.add(e.source);
    }
    return s;
  }, [activeFocusId, visibleEdges]);

  const searchLower = searchQuery.trim().toLowerCase();

  const svgClientToWorld = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const viewW = layoutMode === "orbital" ? ORBIT_WORLD.width : 1160;
    const viewH = layoutMode === "orbital" ? ORBIT_WORLD.height : 640;
    const scaleX = viewW / Math.max(1, rect.width);
    const scaleY = viewH / Math.max(1, rect.height);
    const rawX = (clientX - rect.left) * scaleX;
    const rawY = (clientY - rect.top) * scaleY;
    return {
      x: (rawX - pan.x) / zoom,
      y: (rawY - pan.y) / zoom,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingNodeId) {
      const pt = svgClientToWorld(e.clientX, e.clientY);
      if (layoutMode === "orbital") {
        setDragCoords((prev) => ({
          ...prev,
          [draggingNodeId]: { x: pt.x, y: pt.y },
        }));
      } else {
        setDragCoords((prev) => ({
          ...prev,
          [draggingNodeId]: {
            x: Math.max(16, Math.min(980, pt.x - 83)),
            y: Math.max(16, Math.min(560, pt.y - 33)),
          },
        }));
      }
      return;
    }

    if (isPanning) {
      const dx = e.clientX - panStart.x;
      const dy = e.clientY - panStart.y;
      setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
      setPanStart({ x: e.clientX, y: e.clientY });
    }
  };

  const handlePointerUp = () => {
    if (draggingNodeId && dragCoords[draggingNodeId] && layoutMode !== "orbital") {
      const pos = dragCoords[draggingNodeId];
      onMoveNodePosition(draggingNodeId, pos.x, pos.y);
    }
    setDraggingNodeId(null);
    setIsPanning(false);
  };

  const viewWidth = layoutMode === "orbital" ? ORBIT_WORLD.width : 1160;
  const viewHeight = layoutMode === "orbital" ? ORBIT_WORLD.height : 640;

  const hoveredNode = hoveredNodeId ? positionedNodes.get(hoveredNodeId) : null;

  return (
    <div className="relative rounded-2xl border border-slate-800/90 bg-[#070c18] overflow-hidden shadow-2xl">
      {/* Top Floating Canvas Toolbar: Path Tracer + Zoom/Pan Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        {/* Shortest Path & Blast Radius Tracer */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-cyan-400 font-semibold">
            <Route className="w-3.5 h-3.5" />
            <span>Blast-Radius & Path Tracer:</span>
          </span>
          <select
            aria-label="Trace start node"
            value={pathStartId}
            onChange={(e) => setPathStartId(e.target.value)}
            className="bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
          >
            <option value="">From Node…</option>
            {nodes.map((n) => (
              <option key={`start-${n.id}`} value={n.id}>
                {n.icon} {n.label}
              </option>
            ))}
          </select>
          <span className="text-slate-500 font-mono">→</span>
          <select
            aria-label="Trace target node"
            value={pathEndId}
            onChange={(e) => setPathEndId(e.target.value)}
            className="bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
          >
            <option value="">To Node…</option>
            {nodes.map((n) => (
              <option key={`end-${n.id}`} value={n.id}>
                {n.icon} {n.label}
              </option>
            ))}
          </select>
          {tracedPath.length > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-mono text-[11px]">
              <Sparkles className="w-3 h-3" />
              {tracedPath.length - 1} hop(s): {tracedPath.join(" → ")}
            </span>
          )}
          {(pathStartId || pathEndId) && (
            <button
              type="button"
              onClick={() => {
                setPathStartId("");
                setPathEndId("");
              }}
              className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {/* Zoom & Canvas Reset Buttons */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-mono text-slate-400 mr-1 hidden sm:inline">
            Zoom {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.65, Number((z + 0.15).toFixed(2))))}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-cyan-400 hover:border-slate-700 cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-cyan-400 hover:border-slate-700 cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
              setDragCoords({});
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300 hover:text-cyan-400 hover:border-slate-700 inline-flex items-center gap-1 cursor-pointer"
            title="Reset view"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Fit</span>
          </button>
        </div>
      </div>

      {/* Hover Quick-Preview Card on Top-Right of Canvas */}
      {hoveredNode && (
        <div className="hidden md:block absolute top-14 right-4 z-20 w-72 rounded-xl border border-slate-700/90 bg-slate-950/95 p-3.5 shadow-2xl backdrop-blur-md pointer-events-none">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-lg">{hoveredNode.icon}</span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {hoveredNode.label}
                </div>
                <div className="text-[10px] font-mono text-cyan-400 truncate">
                  [{hoveredNode.platform}] · {hoveredNode.codebasePath}
                </div>
              </div>
            </div>
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold shrink-0"
              style={{
                backgroundColor: STATUS_META[hoveredNode.status]?.bg,
                color: STATUS_META[hoveredNode.status]?.color,
                border: `1px solid ${STATUS_META[hoveredNode.status]?.border}`,
              }}
            >
              {STATUS_META[hoveredNode.status]?.label || hoveredNode.status}
            </span>
          </div>
          <p className="text-[11px] text-slate-300 mt-2 line-clamp-2 leading-relaxed">
            {hoveredNode.roleDescription}
          </p>
          <div className="grid grid-cols-3 gap-1.5 mt-2.5 pt-2 border-t border-slate-800/80 text-[10px] font-mono">
            <div>
              <span className="text-slate-500 block">Latency</span>
              <span className="text-slate-100 font-bold">
                {hoveredNode.latencyMs}ms
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">CPU / Mem</span>
              <span className="text-slate-100 font-bold">
                {hoveredNode.cpuPercent}% · {hoveredNode.memoryMb}M
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">SHA Parity</span>
              <span
                className={`font-bold ${
                  hoveredNode.deployedSha !== hoveredNode.intendedSha
                    ? "text-rose-400"
                    : "text-emerald-400"
                }`}
              >
                {hoveredNode.deployedSha || "live"}
              </span>
            </div>
          </div>
          <div className="mt-2 text-[10px] font-mono text-cyan-400">
            Click node to open Deep Diagnostic & Action Drawer →
          </div>
        </div>
      )}

      {/* Interactive SVG Graph Surface */}
      <svg
        ref={svgRef}
        data-testid="interactive-admin-graph-svg"
        viewBox={`0 0 ${viewWidth} ${viewHeight}`}
        onPointerDown={(e) => {
          if (e.target === svgRef.current) {
            setIsPanning(true);
            setPanStart({ x: e.clientX, y: e.clientY });
          }
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="w-full h-auto min-h-[540px] max-h-[700px] select-none block cursor-grab active:cursor-grabbing"
        style={{
          background:
            "radial-gradient(circle at 50% 42%, #0f1b33 0%, #070c18 72%, #050811 100%)",
        }}
      >
        <defs>
          <pattern
            id="supreme-grid"
            width="32"
            height="32"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 32 0 L 0 0 0 32"
              fill="none"
              stroke="#1e293b"
              strokeWidth="0.6"
              strokeOpacity="0.65"
            />
          </pattern>
          <filter id="glow-cyan" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        <rect width="100%" height="100%" fill="url(#supreme-grid)" />

        <g
          transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}
          style={{ transformOrigin: "0 0" }}
        >
          {/* Background Mode Guides: Planetary Rings OR 5 Architectural Tier Swimlanes */}
          {layoutMode === "orbital" ? (
            <g>
              {[145, 235, 320, 365].map((ring, idx) => (
                <g key={`orbit-ring-${ring}`}>
                  <ellipse
                    cx={ORBIT_CENTER.x}
                    cy={ORBIT_CENTER.y}
                    rx={ring * 1.26}
                    ry={ring * 0.92}
                    fill="none"
                    stroke="#1e293b"
                    strokeWidth="1.2"
                    strokeDasharray={idx % 2 === 0 ? "5 6" : "2 5"}
                  />
                  <text
                    x={ORBIT_CENTER.x + 8}
                    y={ORBIT_CENTER.y - ring * 0.92 + 13}
                    fill="#475569"
                    fontSize="9.5"
                    fontFamily="monospace"
                    fontWeight="600"
                  >
                    RING {idx + 1} ·{" "}
                    {ring === 145
                      ? "CLOUD PROVIDERS & DATA"
                      : ring === 235
                        ? "GITHUB REPOS & CLIENT SURFACES"
                        : ring === 320
                          ? "RENDER MICROSERVICES FLEET"
                          : "AUTONOMOUS CI & HITL AGENTS"}
                  </text>
                </g>
              ))}
            </g>
          ) : (
            <g>
              {TIER_BANDS.map((band) => (
                <g key={`tier-band-${band.tier}`}>
                  <rect
                    x="18"
                    y={band.y}
                    width={viewWidth - 36}
                    height={band.height}
                    rx="14"
                    fill={band.color}
                    stroke={band.border}
                    strokeWidth="1"
                    strokeDasharray="4 4"
                  />
                  <text
                    x="32"
                    y={band.y + 16}
                    fill="#64748b"
                    fontSize="9.5"
                    fontFamily="monospace"
                    fontWeight="700"
                    letterSpacing="0.06em"
                  >
                    {band.label}
                  </text>
                </g>
              ))}
            </g>
          )}

          {/* Dependency Edges */}
          {visibleEdges.map((edge) => {
            const src = positionedNodes.get(edge.source);
            const tgt = positionedNodes.get(edge.target);
            if (!src || !tgt) return null;

            const isSelectedEdge = selectedEdgeId === edge.id;
            const isTracedEdge = tracedEdgeSet.has(edge.id);
            const isBroken =
              edge.status === "blocked" ||
              src.status === "critical" ||
              tgt.status === "critical";
            const isDegraded =
              edge.status === "degraded" ||
              src.status === "degraded" ||
              tgt.status === "degraded" ||
              src.status === "drift" ||
              tgt.status === "drift";

            const isConnectedToFocus =
              activeFocusId &&
              (edge.source === activeFocusId || edge.target === activeFocusId);

            const dimmed =
              Boolean(activeFocusId) && !isConnectedToFocus && !isTracedEdge;

            const strokeColor = isTracedEdge
              ? "#22d3ee"
              : isSelectedEdge
                ? "#38bdf8"
                : isBroken
                  ? "#ef4444"
                  : isDegraded
                    ? "#f59e0b"
                    : EDGE_KIND_COLORS[edge.kind] || "#475569";

            const pathD = edgeCurvePath(src.cx, src.cy, tgt.cx, tgt.cy);
            const midX = (src.cx + tgt.cx) / 2;
            const midY = (src.cy + tgt.cy) / 2;

            return (
              <g
                key={edge.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectEdge(edge.id);
                }}
                className="cursor-pointer group"
                opacity={dimmed ? 0.22 : 1}
              >
                {/* Invisible wider hit area for effortless clicking */}
                <path
                  d={pathD}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="14"
                />
                {/* Main visible edge curve */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={
                    isTracedEdge || isSelectedEdge
                      ? 3.2
                      : isConnectedToFocus
                        ? 2.4
                        : 1.6
                  }
                  strokeDasharray={
                    edge.status === "blocked"
                      ? "3 5"
                      : isDegraded
                        ? "6 4"
                        : "8 5"
                  }
                  opacity={
                    isTracedEdge || isSelectedEdge || isConnectedToFocus
                      ? 0.98
                      : 0.68
                  }
                >
                  {edge.status !== "blocked" && (
                    <animate
                      attributeName="stroke-dashoffset"
                      from="0"
                      to="-26"
                      dur={isBroken ? "0.7s" : isDegraded ? "1.3s" : "1.9s"}
                      repeatCount="indefinite"
                    />
                  )}
                </path>

                {/* Edge Protocol / RPM Pill shown when selected, traced, or connected to focused node */}
                {(isSelectedEdge || isTracedEdge || isConnectedToFocus) && (
                  <g transform={`translate(${midX}, ${midY})`}>
                    <rect
                      x="-48"
                      y="-10"
                      width="96"
                      height="19"
                      rx="6"
                      fill="#090f1f"
                      stroke={strokeColor}
                      strokeWidth="1"
                    />
                    <text
                      textAnchor="middle"
                      y="3"
                      fontSize="8.5"
                      fontFamily="monospace"
                      fontWeight="600"
                      fill="#e2e8f0"
                    >
                      {edge.label || edge.kind.toUpperCase()} · {edge.rpm}rpm
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Clickable Graph Nodes */}
          {Array.from(positionedNodes.values()).map((node) => {
            const isSelected = selectedNodeId === node.id;
            const isHovered = hoveredNodeId === node.id;
            const isTraced = tracedNodeSet.has(node.id);
            const isSearchMatch =
              searchLower.length > 0 &&
              (node.label.toLowerCase().includes(searchLower) ||
                node.platform.toLowerCase().includes(searchLower) ||
                node.codebasePath.toLowerCase().includes(searchLower) ||
                node.deployedSha.toLowerCase().includes(searchLower));

            const dimmed =
              (Boolean(activeFocusId) &&
                !connectedNeighborIds.has(node.id) &&
                !isTraced) ||
              (searchLower.length > 0 && !isSearchMatch);

            const statusInfo = STATUS_META[node.status] || STATUS_META.healthy;
            const kindInfo = KIND_META[node.kind] || KIND_META.service;
            const hasShaDrift =
              node.deployedSha &&
              node.intendedSha &&
              node.deployedSha !== node.intendedSha;

            const topLeftX = node.cx - node.cardW / 2;
            const topLeftY = node.cy - node.cardH / 2;

            return (
              <g
                key={node.id}
                data-testid={`graph-node-${node.id}`}
                transform={`translate(${topLeftX}, ${topLeftY})`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectNode(node.id);
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDraggingNodeId(node.id);
                }}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                className="cursor-pointer"
                opacity={dimmed ? 0.3 : 1}
              >
                {/* Critical / Drift / Search Outer Halo Ring */}
                {(node.status === "critical" ||
                  node.status === "degraded" ||
                  hasShaDrift ||
                  isSelected ||
                  isTraced ||
                  isSearchMatch) && (
                  <rect
                    x="-5"
                    y="-5"
                    width={node.cardW + 10}
                    height={node.cardH + 10}
                    rx="14"
                    fill="none"
                    stroke={
                      isSelected || isTraced || isSearchMatch
                        ? "#38bdf8"
                        : statusInfo.color
                    }
                    strokeWidth={isSelected || isTraced ? "2.4" : "1.8"}
                    strokeDasharray={hasShaDrift ? "4 3" : undefined}
                    opacity={isSelected || isTraced ? 0.95 : 0.55}
                  />
                )}

                {/* Node Card Body */}
                <rect
                  width={node.cardW}
                  height={node.cardH}
                  rx="11"
                  fill={isSelected || isHovered ? "#111c35" : "#0b1324"}
                  stroke={
                    isSelected
                      ? "#38bdf8"
                      : isTraced
                        ? "#22d3ee"
                        : statusInfo.color
                  }
                  strokeWidth={isSelected || isTraced ? "2.4" : "1.5"}
                />

                {/* Top-Left Category Accent Bar */}
                <rect
                  x="0"
                  y="10"
                  width="3.5"
                  height={node.cardH - 20}
                  rx="2"
                  fill={kindInfo.accent}
                />

                {/* Node Icon */}
                <text x="12" y="24" fontSize="15">
                  {node.icon}
                </text>

                {/* Node Status Indicator Dot */}
                <circle
                  cx={node.cardW - 13}
                  cy="14"
                  r="4.5"
                  fill={statusInfo.color}
                />

                {/* Node Primary Label */}
                <text
                  x="33"
                  y="22"
                  fontSize="11"
                  fontWeight="700"
                  fill="#f8fafc"
                  fontFamily="system-ui, sans-serif"
                >
                  {node.label.length > 18
                    ? node.label.slice(0, 17) + "…"
                    : node.label}
                </text>

                {/* Platform & Latency Row */}
                <text
                  x="12"
                  y="40"
                  fontSize="9"
                  fontFamily="monospace"
                  fontWeight="600"
                  fill="#38bdf8"
                >
                  [{node.platform}]
                </text>

                <text
                  x={node.cardW - 10}
                  y="40"
                  textAnchor="end"
                  fontSize="9"
                  fontFamily="monospace"
                  fontWeight="700"
                  fill={
                    node.latencyMs > 1500
                      ? "#fbbf24"
                      : node.status === "critical"
                        ? "#f87171"
                        : "#34d399"
                  }
                >
                  {node.latencyMs}ms
                </text>

                {/* Bottom Codebase Path or SHA Drift Warning */}
                {hasShaDrift ? (
                  <g transform={`translate(12, 46)`}>
                    <rect
                      x="0"
                      y="0"
                      width={node.cardW - 24}
                      height="13"
                      rx="4"
                      fill="rgba(244, 63, 94, 0.2)"
                      stroke="rgba(244, 63, 94, 0.5)"
                      strokeWidth="0.8"
                    />
                    <text
                      x="6"
                      y="9.5"
                      fontSize="8"
                      fontFamily="monospace"
                      fontWeight="700"
                      fill="#fda4af"
                    >
                      DRIFT {node.deployedSha} ≠ {node.intendedSha}
                    </text>
                  </g>
                ) : (
                  <text
                    x="12"
                    y="55"
                    fontSize="8.5"
                    fontFamily="monospace"
                    fill="#94a3b8"
                  >
                    {node.codebasePath.length > 23
                      ? node.codebasePath.slice(0, 21) + "…"
                      : node.codebasePath}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Bottom Interactive Legend & Quick-Fix Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-slate-800/80 bg-slate-950/90 text-[11px] font-mono text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            Healthy
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            Degraded
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
            SHA Drift
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
            Critical / Circuit Open
          </span>
          <span className="text-slate-600 hidden lg:inline">|</span>
          <span className="text-cyan-400 hidden sm:inline">
            Click ANY node or edge to inspect live telemetry & execute admin actions
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onQuickAction("svc-primary", "SYNC_SHA_DRIFT", { scope: "fleet" })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-[11px] font-semibold cursor-pointer transition-colors"
          >
            <GitCommit className="w-3 h-3" />
            <span>Sync All SHA Drift</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAction("prov-supabase", "HEAL_SUPABASE_POOL")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[11px] font-semibold cursor-pointer transition-colors"
          >
            <Activity className="w-3 h-3" />
            <span>Heal Supabase Pool</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAction("prov-redis", "ROTATE_REDIS_CHAIN")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-[11px] font-semibold cursor-pointer transition-colors"
          >
            <AlertOctagon className="w-3 h-3" />
            <span>Rotate Upstash Slot</span>
          </button>
        </div>
      </div>
    </div>
  );
};
