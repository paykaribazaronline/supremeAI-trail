// বাংলা মন্তব্য: ডার্ক টেলিমেট্রি ক্যানভাসে ৪-সুইমলেন মাল্টি-কালার ডিপেন্ডেন্সি গ্রাফ — হেলথ স্ট্যাটাস আইকন ওভারলে, লাল ব্রোকেন এজ, পাথ/ব্লাস্ট-রেডিয়াস হাইলাইট ও মিনিম্যাপ।

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Expand,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Tag,
} from 'lucide-react';
import {
  EDGE_KIND_META,
  NODE_STATUS_STYLE,
  type GraphEdgeItem,
  type GraphEdgeKind,
  type GraphLevelView,
  type GraphNodeItem,
} from './adminGraphTypes';
import {
  NodeStatusIconOverlay,
  normalizeOverlayHealth,
} from './NodeStatusIconOverlay';

import {
  CanvasHealthFilterDock,
  type GraphStatusCounts,
  type GraphStatusFilter,
} from './CanvasHealthFilterDock';

export type { GraphStatusCounts, GraphStatusFilter };

interface SwimlaneGraphCanvasProps {
  view: GraphLevelView;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  searchQuery: string;
  issuesOnly: boolean;
  statusFilter?: GraphStatusFilter;
  statusCounts?: GraphStatusCounts;
  onStatusFilterChange?: (next: GraphStatusFilter) => void;
  onToggleIssuesOnly?: () => void;
  highlightedNodeIds?: Set<string> | null;
  highlightedEdgeIds?: Set<string> | null;
  highlightModeLabel?: string | null;
  onClearHighlight?: () => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onSelectNode: (node: GraphNodeItem) => void;
  onInspectNode: (node: GraphNodeItem) => void;
  onShowNodeLogs?: (node: GraphNodeItem) => void;
  onRestartNode?: (node: GraphNodeItem) => void;
  onDrainNode?: (node: GraphNodeItem) => void;
  onSelectEdge: (edge: GraphEdgeItem) => void;
  onClearSelection: () => void;
}

interface PositionedNode {
  node: GraphNodeItem;
  x: number;
  y: number;
  w: number;
  h: number;
  laneIndex: number;
}

interface LaneBox {
  id: string;
  label: string;
  accent: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const NODE_W = 248;
const NODE_H = 108;
const LANE_PAD_X = 20;
const LANE_HEADER_H = 38;
const LANE_PAD_BOTTOM = 22;
const LANE_W = NODE_W + LANE_PAD_X * 2;
const LANE_GAP = 88;
const NODE_GAP_Y = 18;
const CANVAS_PAD_X = 36;
const CANVAS_PAD_Y = 30;

const EDGE_KINDS: GraphEdgeKind[] = ['control', 'runtime', 'data', 'deploy', 'auth', 'secret'];

function truncateText(text: string, maxChars: number): string {
  if (!text) return '';
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 1))}…`;
}

export const SwimlaneGraphCanvas: React.FC<SwimlaneGraphCanvasProps> = ({
  view,
  selectedNodeId,
  selectedEdgeId,
  searchQuery,
  issuesOnly,
  statusFilter = 'all',
  statusCounts,
  onStatusFilterChange,
  onToggleIssuesOnly,
  highlightedNodeIds = null,
  highlightedEdgeIds = null,
  highlightModeLabel = null,
  onClearHighlight,
  isExpanded = false,
  onToggleExpand,
  onSelectNode,
  onInspectNode,
  onShowNodeLogs,
  onRestartNode,
  onDrainNode,
  onSelectEdge,
  onClearSelection,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 1080, height: 600 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [showAllEdgeLabels, setShowAllEdgeLabels] = useState(false);
  const [activeEdgeKinds, setActiveEdgeKinds] = useState<Set<GraphEdgeKind>>(
    () => new Set(EDGE_KINDS)
  );
  const [brokenEdgesOnly, setBrokenEdgesOnly] = useState(false);

  // Measure container dynamically
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, []);

  // Deterministic swimlane column layout matching the architecture map
  const layout = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filteredNodes = view.nodes.filter((n) => {
      if (issuesOnly && !n.isExternalBridge && n.status === 'healthy' && n.incidentCount === 0) {
        return false;
      }
      if (statusFilter !== 'all' && !n.isExternalBridge && n.status !== statusFilter) {
        return false;
      }
      if (query) {
        const hay = `${n.title} ${n.subtitle} ${n.summaryLine} ${n.statusText}`.toLowerCase();
        return hay.includes(query);
      }
      return true;
    });

    const visibleNodeIds = new Set(filteredNodes.map((n) => n.id));
    const lanesToRender = view.lanes.filter((lane) =>
      filteredNodes.some((n) => n.lane === lane.id)
    );
    const effectiveLanes = lanesToRender.length > 0 ? lanesToRender : view.lanes;

    const laneCounts = effectiveLanes.map(
      (lane) => filteredNodes.filter((n) => n.lane === lane.id).length
    );
    const maxNodesInLane = Math.max(1, ...laneCounts);
    const contentHeight =
      LANE_HEADER_H +
      maxNodesInLane * NODE_H +
      Math.max(0, maxNodesInLane - 1) * NODE_GAP_Y +
      LANE_PAD_BOTTOM;
    const laneHeight = Math.max(410, contentHeight);

    const laneBoxes: LaneBox[] = [];
    const positionedNodes: PositionedNode[] = [];
    const nodeMap = new Map<string, PositionedNode>();

    effectiveLanes.forEach((lane, laneIdx) => {
      const laneX = CANVAS_PAD_X + laneIdx * (LANE_W + LANE_GAP);
      const laneY = CANVAS_PAD_Y;
      laneBoxes.push({
        id: lane.id,
        label: lane.label,
        accent: lane.accent,
        x: laneX,
        y: laneY,
        w: LANE_W,
        h: laneHeight,
      });

      const laneNodes = filteredNodes.filter((n) => n.lane === lane.id);
      const stackH =
        laneNodes.length * NODE_H + Math.max(0, laneNodes.length - 1) * NODE_GAP_Y;
      const availableH = laneHeight - LANE_HEADER_H - LANE_PAD_BOTTOM;
      const startY = laneY + LANE_HEADER_H + Math.max(0, (availableH - stackH) / 2);

      laneNodes.forEach((node, idx) => {
        const pos: PositionedNode = {
          node,
          x: laneX + LANE_PAD_X,
          y: startY + idx * (NODE_H + NODE_GAP_Y),
          w: NODE_W,
          h: NODE_H,
          laneIndex: laneIdx,
        };
        positionedNodes.push(pos);
        nodeMap.set(node.id, pos);
      });
    });

    const visibleEdges = view.edges.filter((edge) => {
      if (!visibleNodeIds.has(edge.source) || !visibleNodeIds.has(edge.target)) return false;
      if (brokenEdgesOnly) return edge.health === 'error' || edge.health === 'warning';
      return activeEdgeKinds.has(edge.kind) || edge.health === 'error';
    });

    // Separate parallel curves between the same pair
    const pairIndexMap = new Map<string, GraphEdgeItem[]>();
    for (const edge of visibleEdges) {
      const key = `${edge.source}->${edge.target}`;
      const arr = pairIndexMap.get(key) ?? [];
      arr.push(edge);
      pairIndexMap.set(key, arr);
    }

    const routedEdges = visibleEdges
      .map((edge) => {
        const src = nodeMap.get(edge.source);
        const dst = nodeMap.get(edge.target);
        if (!src || !dst) return null;

        const key = `${edge.source}->${edge.target}`;
        const siblings = pairIndexMap.get(key) ?? [edge];
        const sibIdx = siblings.findIndex((s) => s.id === edge.id);
        const offsetIdx = sibIdx - (siblings.length - 1) / 2;
        const portOffsetY = offsetIdx * 18;

        const sameLane = src.laneIndex === dst.laneIndex;
        const forward = dst.x >= src.x;

        let pathD: string;
        let midX: number;
        let midY: number;

        if (sameLane) {
          const x1 = src.x + src.w;
          const y1 = src.y + src.h / 2 + portOffsetY;
          const x2 = dst.x + dst.w;
          const y2 = dst.y + dst.h / 2 + portOffsetY;
          const bulge = 52 + Math.abs(offsetIdx) * 18;
          pathD = `M ${x1} ${y1} C ${x1 + bulge} ${y1}, ${x2 + bulge} ${y2}, ${x2} ${y2}`;
          midX = x1 + bulge * 0.75;
          midY = (y1 + y2) / 2;
        } else if (forward) {
          const x1 = src.x + src.w;
          const y1 = src.y + src.h / 2 + portOffsetY;
          const x2 = dst.x;
          const y2 = dst.y + dst.h / 2 + portOffsetY;
          const dx = Math.max(54, (x2 - x1) * 0.48);
          const curveBend = offsetIdx * 24;
          pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1 + curveBend}, ${x2 - dx} ${y2 + curveBend}, ${x2} ${y2}`;
          midX = (x1 + x2) / 2;
          midY = (y1 + y2) / 2 + curveBend * 0.65;
        } else {
          const x1 = src.x;
          const y1 = src.y + src.h / 2 + portOffsetY;
          const x2 = dst.x + dst.w;
          const y2 = dst.y + dst.h / 2 + portOffsetY;
          const dx = Math.max(54, (x1 - x2) * 0.48);
          pathD = `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`;
          midX = (x1 + x2) / 2;
          midY = (y1 + y2) / 2;
        }

        return { edge, pathD, midX, midY };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    const worldW =
      CANVAS_PAD_X * 2 +
      effectiveLanes.length * LANE_W +
      Math.max(0, effectiveLanes.length - 1) * LANE_GAP;
    const worldH = CANVAS_PAD_Y * 2 + laneHeight;

    return { laneBoxes, positionedNodes, routedEdges, worldW, worldH };
  }, [view, searchQuery, issuesOnly, statusFilter, activeEdgeKinds, brokenEdgesOnly]);

  const fitToView = useCallback(() => {
    const padX = 28;
    const topReserve = 46;
    const bottomReserve = 46;
    const usableW = Math.max(320, viewportSize.width - padX * 2);
    const usableH = Math.max(240, viewportSize.height - topReserve - bottomReserve);
    const scaleX = usableW / Math.max(1, layout.worldW);
    const scaleY = usableH / Math.max(1, layout.worldH);
    const nextZoom = Math.min(1.08, Math.max(0.45, Math.min(scaleX, scaleY)));
    const nextPanX = (viewportSize.width - layout.worldW * nextZoom) / 2;
    const nextPanY = Math.max(
      topReserve,
      topReserve + (usableH - layout.worldH * nextZoom) / 2
    );
    setZoom(Number(nextZoom.toFixed(3)));
    setPan({ x: Math.round(nextPanX), y: Math.round(nextPanY) });
  }, [layout.worldW, layout.worldH, viewportSize.width, viewportSize.height]);

  const pathKey = view.path.join('/');
  useEffect(() => {
    fitToView();
  }, [pathKey, isExpanded, fitToView]);

  const handleZoomBy = useCallback(
    (delta: number) => {
      setZoom((prev) => {
        const next = Math.min(1.85, Math.max(0.4, Number((prev + delta).toFixed(2))));
        const cx = viewportSize.width / 2;
        const cy = viewportSize.height / 2;
        setPan((p) => ({
          x: Math.round(cx - ((cx - p.x) / prev) * next),
          y: Math.round(cy - ((cy - p.y) / prev) * next),
        }));
        return next;
      });
    },
    [viewportSize.width, viewportSize.height]
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      handleZoomBy(e.deltaY < 0 ? 0.1 : -0.1);
    },
    [handleZoomBy]
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const target = e.target as Element;
    if (target.closest('[data-graph-interactive="true"]')) return;
    setIsDragging(true);
    dragOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDragging || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.x;
    const dy = e.clientY - dragOriginRef.current.y;
    setPan({
      x: Math.round(dragOriginRef.current.panX + dx),
      y: Math.round(dragOriginRef.current.panY + dy),
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragOriginRef.current = null;
  };

  const toggleEdgeKind = (kind: GraphEdgeKind) => {
    setBrokenEdgesOnly(false);
    setActiveEdgeKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) {
        if (next.size > 1) next.delete(kind);
      } else {
        next.add(kind);
      }
      return next;
    });
  };

  const hoveredEdge = useMemo(
    () => view.edges.find((e) => e.id === hoveredEdgeId) ?? null,
    [view.edges, hoveredEdgeId]
  );

  const focusedNodeId = hoveredNodeId || selectedNodeId;
  const focusedEdgeId = hoveredEdgeId || selectedEdgeId;
  const hasExplicitHighlight = Boolean(highlightedNodeIds && highlightedNodeIds.size > 0);

  // Minimap viewport math
  const miniW = 196;
  const miniH = 112;
  const miniScale = Math.min(
    (miniW - 16) / Math.max(1, layout.worldW),
    (miniH - 16) / Math.max(1, layout.worldH)
  );
  const miniOffsetX = (miniW - layout.worldW * miniScale) / 2;
  const miniOffsetY = (miniH - layout.worldH * miniScale) / 2;
  const viewRectX = miniOffsetX + (-pan.x / zoom) * miniScale;
  const viewRectY = miniOffsetY + (-pan.y / zoom) * miniScale;
  const viewRectW = (viewportSize.width / zoom) * miniScale;
  const viewRectH = (viewportSize.height / zoom) * miniScale;

  const handleMinimapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const worldClickX = (clickX - miniOffsetX) / miniScale;
    const worldClickY = (clickY - miniOffsetY) / miniScale;
    setPan({
      x: Math.round(viewportSize.width / 2 - worldClickX * zoom),
      y: Math.round(viewportSize.height / 2 - worldClickY * zoom),
    });
  };

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      data-testid="swimlane-graph-canvas"
      className={`relative flex-1 rounded-xl overflow-hidden border border-slate-800/90 bg-[#050914] select-none ${
        isExpanded
          ? 'min-h-[740px] h-[calc(100vh-118px)]'
          : 'min-h-[580px] h-[calc(100vh-185px)] max-h-[860px]'
      }`}
      style={{
        backgroundImage:
          'radial-gradient(rgba(56, 189, 248, 0.11) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* Respect prefers-reduced-motion for all graph SVG animations */}
      <style>{`
        @keyframes adminGraphFlow {
          from { stroke-dashoffset: 24; }
          to { stroke-dashoffset: 0; }
        }
        @keyframes adminCriticalPulse {
          0%, 100% { opacity: 0.9; }
          50% { opacity: 0.25; }
        }
        .admin-edge-error-flow {
          animation: adminGraphFlow 1.1s linear infinite;
        }
        .admin-status-critical-ring {
          animation: adminCriticalPulse 1.6s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .admin-edge-error-flow,
          .admin-status-critical-ring {
            animation: none;
          }
        }
      `}</style>

      {/* Main Interactive SVG Telemetry Map */}
      <svg
        width="100%"
        height="100%"
        className={`block w-full h-full ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClearSelection();
        }}
        role="img"
        aria-label={`${view.title} interactive dependency graph`}
      >
        <defs>
          <filter id="admin-red-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="admin-cyan-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* 1. Swimlane Columns */}
          {layout.laneBoxes.map((lane) => (
            <g key={lane.id}>
              <rect
                x={lane.x}
                y={lane.y}
                width={lane.w}
                height={lane.h}
                rx={14}
                fill="rgba(9, 18, 36, 0.72)"
                stroke="rgba(56, 189, 248, 0.14)"
                strokeWidth={1}
              />
              <text
                x={lane.x + lane.w / 2}
                y={lane.y + 23}
                textAnchor="middle"
                fill={lane.accent}
                fontSize={10.5}
                fontWeight={700}
                letterSpacing="0.14em"
                className="font-mono uppercase"
              >
                {truncateText(lane.label.toUpperCase(), 28)}
              </text>
            </g>
          ))}

          {/* 2. Multi-Color Real-Data Interconnections (Auto-RED on Problem) */}
          {layout.routedEdges.map(({ edge, pathD, midX, midY }) => {
            const isError = edge.health === 'error';
            const isWarn = edge.health === 'warning';
            const isUnknown = edge.health === 'unknown';
            const isPathHighlighted = Boolean(highlightedEdgeIds?.has(edge.id));

            const baseColor = isPathHighlighted
              ? isError
                ? '#ef4444'
                : '#38bdf8'
              : isError
                ? '#ef4444'
                : isWarn
                  ? '#eab308'
                  : isUnknown
                    ? '#64748b'
                    : EDGE_KIND_META[edge.kind].color;

            const isSelected = selectedEdgeId === edge.id;
            const isHovered = hoveredEdgeId === edge.id;
            const isConnectedToFocusedNode =
              focusedNodeId !== null &&
              (edge.source === focusedNodeId || edge.target === focusedNodeId);
            const dimOther =
              (hasExplicitHighlight && !isPathHighlighted) ||
              (!hasExplicitHighlight &&
                ((focusedNodeId !== null && !isConnectedToFocusedNode) ||
                  (focusedEdgeId !== null && focusedEdgeId !== edge.id)));

            const opacity =
              isPathHighlighted || isSelected || isHovered || isError
                ? 1
                : dimOther
                  ? 0.16
                  : 0.78;

            const strokeWidth =
              isPathHighlighted || isSelected || isHovered
                ? 3.1
                : isError
                  ? 2.4
                  : isWarn
                    ? 1.9
                    : 1.65;
            const dashArray = isError
              ? '7 4'
              : isWarn
                ? '5 4'
                : isUnknown
                  ? '2 4'
                  : undefined;

            return (
              <g
                key={edge.id}
                data-graph-interactive="true"
                data-testid={`graph-edge-${edge.id}`}
                data-edge-health={edge.health}
                data-edge-kind={edge.kind}
                data-highlighted={isPathHighlighted ? 'true' : undefined}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectEdge(edge);
                }}
                onMouseEnter={() => setHoveredEdgeId(edge.id)}
                onMouseLeave={() => setHoveredEdgeId((prev) => (prev === edge.id ? null : prev))}
              >
                <path d={pathD} fill="none" stroke="transparent" strokeWidth={14} />

                <path
                  d={pathD}
                  fill="none"
                  stroke={baseColor}
                  strokeWidth={strokeWidth}
                  strokeDasharray={dashArray}
                  strokeLinecap="round"
                  opacity={opacity}
                  filter={
                    isError
                      ? 'url(#admin-red-glow)'
                      : isPathHighlighted
                        ? 'url(#admin-cyan-glow)'
                        : undefined
                  }
                  className={isError || isPathHighlighted ? 'admin-edge-error-flow' : undefined}
                />

                {/* Midpoint Error Pill for RED broken connections */}
                {isError && (
                  <g transform={`translate(${midX}, ${midY})`}>
                    <rect
                      x={-30}
                      y={-10}
                      width={60}
                      height={20}
                      rx={10}
                      fill="#dc2626"
                      stroke="#fecaca"
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={9.5}
                      fontWeight={700}
                      className="font-mono"
                    >
                      {edge.problemCount > 0 ? `${edge.problemCount} ERR` : 'FAULT'}
                    </text>
                  </g>
                )}

                {/* Metric pill when edge is hovered, selected, path-highlighted, or Show All Labels is ON */}
                {!isError && (showAllEdgeLabels || isHovered || isSelected || isPathHighlighted) && (
                  <g transform={`translate(${midX}, ${midY})`}>
                    <rect
                      x={-52}
                      y={-10}
                      width={104}
                      height={20}
                      rx={6}
                      fill="#0f172a"
                      stroke={baseColor}
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fill="#e2e8f0"
                      fontSize={9.5}
                      fontWeight={600}
                      className="font-mono"
                    >
                      {truncateText(edge.metricText || edge.label, 16)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* 3. Node Cards with Status Icon Overlay (Green/Yellow/Red/Slate) */}
          {layout.positionedNodes.map(({ node, x, y, w, h }) => {
            const st = NODE_STATUS_STYLE[node.status];
            const overlayHealth = normalizeOverlayHealth(node.status);
            const isSelected = selectedNodeId === node.id;
            const isHovered = hoveredNodeId === node.id;
            const isBridge = Boolean(node.isExternalBridge);
            const isPathNode = Boolean(highlightedNodeIds?.has(node.id));
            const dimmedByHighlight = hasExplicitHighlight && !isPathNode;

            return (
              <g
                key={node.id}
                transform={`translate(${x}, ${y})`}
                data-graph-interactive="true"
                data-testid={`graph-node-${node.id}`}
                data-node-status={node.status}
                data-highlighted={isPathNode ? 'true' : undefined}
                role="button"
                tabIndex={0}
                opacity={dimmedByHighlight ? 0.25 : 1}
                aria-label={`${node.title}, ${node.statusText}, ${node.summaryLine}`}
                className="group cursor-pointer outline-none transition-opacity"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectNode(node);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onInspectNode(node);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectNode(node);
                  }
                }}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
              >
                {/* Selection / Path / Hover Outer Ring */}
                {(isSelected || isHovered || isPathNode) && (
                  <rect
                    x={-3.5}
                    y={-3.5}
                    width={w + 7}
                    height={h + 7}
                    rx={12.5}
                    fill="none"
                    stroke={isSelected || isPathNode ? '#38bdf8' : st.color}
                    strokeWidth={isSelected || isPathNode ? 2 : 1.4}
                    opacity={isSelected || isPathNode ? 0.95 : 0.45}
                  />
                )}

                {/* Card Surface */}
                <rect
                  x={0}
                  y={0}
                  width={w}
                  height={h}
                  rx={10}
                  fill={isBridge ? '#0a1222' : '#0d1629'}
                  stroke={st.border}
                  strokeWidth={node.status === 'error' ? 1.85 : 1.25}
                  strokeDasharray={isBridge ? '4 3' : undefined}
                />

                {/* Subtle Top Status Accent Bar */}
                <rect
                  x={10}
                  y={0.8}
                  width={w - 20}
                  height={2}
                  rx={1}
                  fill={st.dot}
                  opacity={node.status === 'unknown' ? 0.35 : 0.75}
                />

                {/* Left & Right Connection Port Anchors */}
                <circle cx={0} cy={h / 2} r={2.8} fill="#1e293b" stroke={st.color} strokeWidth={1} />
                <circle cx={w} cy={h / 2} r={2.8} fill="#1e293b" stroke={st.color} strokeWidth={1} />

                {/* 2-Letter Monogram Box */}
                <rect
                  x={12}
                  y={13}
                  width={32}
                  height={32}
                  rx={7.5}
                  fill={st.badgeBg}
                  stroke={st.border}
                  strokeWidth={1}
                />
                <text
                  x={28}
                  y={33}
                  textAnchor="middle"
                  fill={st.color}
                  fontSize={12}
                  fontWeight={700}
                  className="font-mono"
                >
                  {node.monogram}
                </text>

                {/* Status Icon Overlay Badge on Monogram Corner (Green=Healthy, Yellow=Warning, Red=Critical, Slate=Unknown) */}
                <NodeStatusIconOverlay
                  cx={43}
                  cy={44}
                  radius={7.5}
                  health={overlayHealth}
                  title={`${node.title} — ${node.statusText}`}
                  testId={`node-status-overlay-${node.id}`}
                />

                {/* Title & Subtitle */}
                <text x={54} y={25} fill="#f8fafc" fontSize={12.5} fontWeight={700}>
                  {truncateText(node.title, 22)}
                </text>
                <text x={54} y={40} fill="#94a3b8" fontSize={10} className="font-mono">
                  {truncateText(node.subtitle, 27)}
                </text>

                {/* Short Live Summary Line */}
                <text
                  x={13}
                  y={61}
                  fill={node.status === 'error' ? '#fca5a5' : '#cbd5e1'}
                  fontSize={10}
                >
                  {truncateText(node.summaryLine, 36)}
                </text>

                {/* Bottom Row: Status Label (Left) + Latency/Metric + Drill/Inspect Hint (Right) */}
                <text
                  x={13}
                  y={79}
                  fill={st.color}
                  fontSize={10}
                  fontWeight={700}
                  className="font-mono"
                >
                  {truncateText(node.statusText, 14)}
                </text>

                <text
                  x={w - (node.canDrillDown ? 56 : 13)}
                  y={77}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize={9.5}
                  className="font-mono"
                >
                  {typeof node.latencyMs === 'number'
                    ? `${node.latencyMs}ms`
                    : truncateText(node.metricBadge || '', 13)}
                </text>

                {/* Drill Level Pill + Quick Inspect Button */}
                {node.canDrillDown && (
                  <>
                    <rect
                      x={w - 50}
                      y={65}
                      width={22}
                      height={16}
                      rx={4}
                      fill="rgba(148, 163, 184, 0.12)"
                      stroke="rgba(148, 163, 184, 0.25)"
                      strokeWidth={0.75}
                    />
                    <text
                      x={w - 39}
                      y={76}
                      textAnchor="middle"
                      fill="#cbd5e1"
                      fontSize={9}
                      fontWeight={700}
                      className="font-mono"
                    >
                      {node.isExternalBridge ? '↗' : `L${node.level + 1}`}
                    </text>

                    <g
                      data-testid={`node-inspect-${node.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectNode(node);
                      }}
                    >
                      <title>Inspect {node.title} details, logs & actions without drilling down</title>
                      <rect
                        x={w - 25}
                        y={65}
                        width={16}
                        height={16}
                        rx={4}
                        fill="rgba(56, 189, 248, 0.14)"
                        stroke="rgba(56, 189, 248, 0.42)"
                        strokeWidth={0.8}
                      />
                      <text
                        x={w - 17}
                        y={76.5}
                        textAnchor="middle"
                        fill="#7dd3fc"
                        fontSize={10}
                        fontWeight={700}
                        className="font-mono"
                      >
                        i
                      </text>
                    </g>
                  </>
                )}

                {/* Emergency Node Overlay Quick-Actions Row — calm at rest, sharp on hover/select */}
                {(onShowNodeLogs || onRestartNode || onDrainNode) && (
                  <g
                    transform="translate(12, 85)"
                    className={`transition-opacity duration-150 ${
                      isHovered || isSelected || node.status === 'error'
                        ? 'opacity-100'
                        : 'opacity-70 group-hover:opacity-100 group-focus-within:opacity-100'
                    }`}
                  >
                    {onShowNodeLogs && (
                      <g
                        data-testid={`node-show-logs-${node.id}`}
                        role="button"
                        tabIndex={0}
                        aria-label={`Show Logs for ${node.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onShowNodeLogs(node);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            onShowNodeLogs(node);
                          }
                        }}
                      >
                        <title>Show latest system &amp; health logs for {node.title}</title>
                        <rect
                          x={0}
                          y={0}
                          width={64}
                          height={16}
                          rx={4}
                          fill="rgba(14, 165, 233, 0.14)"
                          stroke="rgba(56, 189, 248, 0.48)"
                          strokeWidth={0.85}
                        />
                        <text
                          x={32}
                          y={11}
                          textAnchor="middle"
                          fill="#7dd3fc"
                          fontSize={8.5}
                          fontWeight={700}
                          className="font-mono"
                        >
                          Show Logs
                        </text>
                      </g>
                    )}

                    {onRestartNode && (
                      <g
                        transform="translate(70, 0)"
                        data-testid={`node-restart-${node.id}`}
                        role="button"
                        tabIndex={0}
                        aria-label={`Restart Node for ${node.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRestartNode(node);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            onRestartNode(node);
                          }
                        }}
                      >
                        <title>Restart Node ({node.title}) — requires confirmation</title>
                        <rect
                          x={0}
                          y={0}
                          width={74}
                          height={16}
                          rx={4}
                          fill="rgba(239, 68, 68, 0.14)"
                          stroke="rgba(248, 113, 113, 0.55)"
                          strokeWidth={0.85}
                        />
                        <text
                          x={37}
                          y={11}
                          textAnchor="middle"
                          fill="#fca5a5"
                          fontSize={8.5}
                          fontWeight={700}
                          className="font-mono"
                        >
                          Restart Node
                        </text>
                      </g>
                    )}

                    {onDrainNode && (
                      <g
                        transform="translate(150, 0)"
                        data-testid={`node-drain-${node.id}`}
                        role="button"
                        tabIndex={0}
                        aria-label={`Drain Traffic for ${node.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDrainNode(node);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            onDrainNode(node);
                          }
                        }}
                      >
                        <title>Drain Traffic ({node.title}) — requires confirmation</title>
                        <rect
                          x={0}
                          y={0}
                          width={74}
                          height={16}
                          rx={4}
                          fill="rgba(245, 158, 11, 0.14)"
                          stroke="rgba(251, 191, 36, 0.55)"
                          strokeWidth={0.85}
                        />
                        <text
                          x={37}
                          y={11}
                          textAnchor="middle"
                          fill="#fde68a"
                          fontSize={8.5}
                          fontWeight={700}
                          className="font-mono"
                        >
                          Drain Traffic
                        </text>
                      </g>
                    )}
                  </g>
                )}

                {/* Top-Right Red Incident Counter Badge */}
                {node.incidentCount > 0 && (
                  <g transform={`translate(${w - 4}, 2)`}>
                    <circle
                      cx={0}
                      cy={0}
                      r={10}
                      fill="#ef4444"
                      stroke="#060b16"
                      strokeWidth={2}
                    />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={9.5}
                      fontWeight={800}
                      className="font-mono"
                    >
                      {node.incidentCount > 99 ? '99' : node.incidentCount}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Floating Top-Left In-Canvas Health Status Filter Dock */}
      {statusCounts && onStatusFilterChange && onToggleIssuesOnly && (
        <CanvasHealthFilterDock
          statusFilter={statusFilter}
          statusCounts={statusCounts}
          issuesOnly={issuesOnly}
          onStatusFilterChange={onStatusFilterChange}
          onToggleIssuesOnly={onToggleIssuesOnly}
        />
      )}

      {/* Active Path / Blast Radius Banner */}
      {highlightModeLabel && (
        <div
          data-testid="graph-highlight-banner"
          className="absolute top-14 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-sky-950/95 border border-sky-500/60 text-xs text-sky-100 shadow-lg"
        >
          <span className="font-mono">{highlightModeLabel}</span>
          {onClearHighlight && (
            <button
              type="button"
              onClick={onClearHighlight}
              className="px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 text-[10px] font-mono text-sky-200"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {/* Empty Filter Overlay */}
      {layout.positionedNodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="px-4 py-3 rounded-lg bg-slate-900/95 border border-slate-700 text-xs text-slate-300">
            No nodes match the current filter. Clear search or reset status filters.
          </div>
        </div>
      )}

      {/* Floating Top-Right Controls Stack (+, -, Zoom %, Fit, Labels, Expand) */}
      <div className="absolute top-3 right-3 flex flex-col items-center gap-1.5 z-10">
        <button
          type="button"
          onClick={() => handleZoomBy(0.15)}
          aria-label="Zoom in"
          title="Zoom in"
          className="w-8 h-8 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center justify-center transition-colors"
        >
          <Plus className="w-4 h-4" />
        </button>
        <div className="px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-800 text-[10px] font-mono tabular-nums text-slate-400">
          {Math.round(zoom * 100)}%
        </div>
        <button
          type="button"
          onClick={() => handleZoomBy(-0.15)}
          aria-label="Zoom out"
          title="Zoom out"
          className="w-8 h-8 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center justify-center transition-colors"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={fitToView}
          aria-label="Fit graph to view"
          title="Fit graph to view"
          className="w-8 h-8 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center justify-center transition-colors"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="toggle-edge-labels-btn"
          aria-pressed={showAllEdgeLabels}
          onClick={() => setShowAllEdgeLabels((v) => !v)}
          aria-label="Toggle all edge telemetry labels"
          title={showAllEdgeLabels ? 'Hide inline edge labels' : 'Show all edge telemetry labels'}
          className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
            showAllEdgeLabels
              ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
              : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700/80 text-slate-300'
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
        </button>
        {onToggleExpand && (
          <button
            type="button"
            data-testid="toggle-canvas-expand-btn"
            aria-pressed={Boolean(isExpanded)}
            onClick={onToggleExpand}
            aria-label={isExpanded ? 'Exit expanded canvas' : 'Expand canvas'}
            title={isExpanded ? 'Collapse canvas' : 'Expand canvas'}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
              isExpanded
                ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700/80 text-slate-300'
            }`}
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Expand className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Hovered Edge Live HUD Callout */}
      {hoveredEdge && (
        <div className="absolute top-14 left-3 z-10 max-w-md px-3 py-2 rounded-lg bg-slate-950/95 border border-slate-700/90 shadow-xl pointer-events-none">
          <div className="flex items-center gap-2 text-xs">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor:
                  hoveredEdge.health === 'error'
                    ? '#ef4444'
                    : hoveredEdge.health === 'warning'
                      ? '#eab308'
                      : EDGE_KIND_META[hoveredEdge.kind].color,
              }}
            />
            <span className="font-semibold text-slate-100">{hoveredEdge.label}</span>
            <span className="font-mono text-[11px] text-slate-400">
              {hoveredEdge.metricText}
            </span>
          </div>
          {hoveredEdge.problemReason && (
            <p className="mt-1 text-[11px] text-red-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-400" />
              <span>{hoveredEdge.problemReason}</span>
            </p>
          )}
        </div>
      )}

      {/* Bottom-Left Multi-Color EDGES Interactive Legend */}
      <div
        data-testid="graph-edge-legend"
        className="absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg bg-[#050914]/92 border border-slate-800/90 backdrop-blur-md max-w-[calc(100%-230px)]"
      >
        <span className="text-[10px] font-mono font-bold tracking-widest text-slate-400 uppercase mr-1">
          EDGES
        </span>
        {EDGE_KINDS.map((kind) => {
          const meta = EDGE_KIND_META[kind];
          const active = !brokenEdgesOnly && activeEdgeKinds.has(kind);
          return (
            <button
              key={kind}
              type="button"
              onClick={() => toggleEdgeKind(kind)}
              title={meta.description}
              className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded text-[11px] font-mono whitespace-nowrap shrink-0 transition-opacity ${
                active ? 'text-slate-200 opacity-100' : 'text-slate-500 opacity-45 hover:opacity-80'
              }`}
            >
              <span
                className="w-3 h-[2px] rounded-full"
                style={{ backgroundColor: meta.color }}
              />
              {meta.label}
            </button>
          );
        })}
        <span className="h-3 w-px bg-slate-800 mx-0.5" />
        <button
          type="button"
          onClick={() => setBrokenEdgesOnly((prev) => !prev)}
          data-testid="toggle-broken-edges"
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono whitespace-nowrap shrink-0 border transition-colors ${
            brokenEdgesOnly
              ? 'bg-red-500/20 border-red-500/60 text-red-300'
              : 'border-transparent text-red-400 hover:bg-red-500/10'
          }`}
        >
          <span className="w-3 h-[2px] rounded-full bg-red-500" />
          broken ({view.stats.brokenEdges})
        </button>
      </div>

      {/* Bottom-Right Interactive Minimap */}
      <div
        data-testid="graph-minimap"
        className="hidden sm:block absolute bottom-3 right-3 z-10 rounded-xl bg-[#050914]/95 border border-sky-500/25 shadow-xl overflow-hidden backdrop-blur-md"
      >
        <svg
          width={miniW}
          height={miniH}
          onClick={handleMinimapClick}
          className="block cursor-pointer"
          aria-label="Graph minimap navigation"
        >
          {layout.routedEdges
            .filter((r) => r.edge.health === 'error')
            .map(({ edge }) => {
              const s = layout.positionedNodes.find((p) => p.node.id === edge.source);
              const t = layout.positionedNodes.find((p) => p.node.id === edge.target);
              if (!s || !t) return null;
              return (
                <line
                  key={`mini-${edge.id}`}
                  x1={miniOffsetX + (s.x + s.w / 2) * miniScale}
                  y1={miniOffsetY + (s.y + s.h / 2) * miniScale}
                  x2={miniOffsetX + (t.x + t.w / 2) * miniScale}
                  y2={miniOffsetY + (t.y + t.h / 2) * miniScale}
                  stroke="#ef4444"
                  strokeWidth={1.2}
                  opacity={0.85}
                />
              );
            })}

          {layout.positionedNodes.map(({ node, x, y, w, h }) => (
            <rect
              key={`mini-node-${node.id}`}
              x={miniOffsetX + x * miniScale}
              y={miniOffsetY + y * miniScale}
              width={Math.max(5, w * miniScale)}
              height={Math.max(3, h * miniScale)}
              rx={1.5}
              fill={NODE_STATUS_STYLE[node.status].dot}
              opacity={selectedNodeId === node.id ? 1 : 0.85}
            />
          ))}

          <rect
            x={Math.max(2, viewRectX)}
            y={Math.max(2, viewRectY)}
            width={Math.min(miniW - 4, Math.max(24, viewRectW))}
            height={Math.min(miniH - 4, Math.max(18, viewRectH))}
            rx={3}
            fill="rgba(56, 189, 248, 0.08)"
            stroke="#38bdf8"
            strokeWidth={1}
          />
        </svg>
      </div>
    </div>
  );
};
