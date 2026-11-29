// বাংলা মন্তব্য: সেন্ট্রাল হাব রেডিয়াল কনস্টেলেশন ওভারভিউ ক্যানভাস — সেন্ট্রাল কোর থেকে সব গ্রুপ, সাব-গ্রুপ, মাল্টি-কালার ইন্টারকানেকশন (সমস্যায় লাল) এবং সরাসরি জাম্প + Show Logs ওভারলে।

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Expand,
  Eye,
  GitFork,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Tag,
  Terminal,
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
import type { GraphStatusFilter } from './SwimlaneGraphCanvas';

export interface RadialSubGroupBranch {
  groupId: string;
  subNodes: GraphNodeItem[];
}

interface RadialOverviewGraphCanvasProps {
  view: GraphLevelView;
  /** Level-2 sub-groups for each Level-1 master group so users can see & jump directly from Overview */
  subGroupBranches: RadialSubGroupBranch[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  searchQuery: string;
  issuesOnly: boolean;
  statusFilter?: GraphStatusFilter;
  highlightedNodeIds?: Set<string> | null;
  highlightedEdgeIds?: Set<string> | null;
  highlightModeLabel?: string | null;
  onClearHighlight?: () => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  /** Clicking a Master Group jumps directly to L2 */
  onSelectGroupNode: (node: GraphNodeItem) => void;
  /** Clicking a Sub-Group jumps directly from Overview to L3 ([groupId, subGroupId]) */
  onJumpToSubGroup: (groupId: string, subNode: GraphNodeItem) => void;
  /** Right-click or Inspect icon opens Inspector without navigating */
  onInspectNode: (node: GraphNodeItem) => void;
  /** Clicking 'Show Logs' on any node overlay opens the dedicated Node Logs Modal */
  onShowNodeLogs: (node: GraphNodeItem) => void;
  onSelectEdge: (edge: GraphEdgeItem) => void;
  onClearSelection: () => void;
}

const WORLD_W = 1480;
const WORLD_H = 920;
const CX = WORLD_W / 2;
const CY = WORLD_H / 2;
const GROUP_RX = 250;
const GROUP_RY = 205;
const SUB_RX = 515;
const SUB_RY = 378;

const EDGE_KINDS: GraphEdgeKind[] = ['control', 'runtime', 'data', 'deploy', 'auth', 'secret'];

// Friendly short relation tag shown along spokes from Center → Group
const GROUP_SPOKE_RELATION: Record<string, string> = {
  'grp-clients': 'surfaces',
  'grp-users': 'identity',
  'grp-edge-ci': 'edge & ci',
  'grp-security': 'governance',
  'grp-control-runtime': 'orchestrates',
  'grp-agents-queue': 'workers',
  'grp-ai-vault': 'inference',
  'grp-data-ops': 'state & ops',
};

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(0, maxLen - 1))}…`;
}

function nodeMatchesFilter(
  node: GraphNodeItem,
  searchQuery: string,
  issuesOnly: boolean,
  statusFilter: GraphStatusFilter
): boolean {
  if (statusFilter !== 'all' && node.status !== statusFilter) return false;
  if (issuesOnly && node.status !== 'error' && node.status !== 'warning' && node.incidentCount === 0) {
    return false;
  }
  const q = searchQuery.trim().toLowerCase();
  if (!q) return true;
  return `${node.title} ${node.subtitle} ${node.summaryLine} ${node.statusText}`
    .toLowerCase()
    .includes(q);
}

interface PlacedRadialNode {
  node: GraphNodeItem;
  x: number;
  y: number;
  r: number;
  angle: number;
  isSubGroup: boolean;
  parentGroupId?: string;
}

export const RadialOverviewGraphCanvas: React.FC<RadialOverviewGraphCanvasProps> = ({
  view,
  subGroupBranches,
  selectedNodeId,
  selectedEdgeId,
  searchQuery,
  issuesOnly,
  statusFilter = 'all',
  highlightedNodeIds = null,
  highlightedEdgeIds = null,
  highlightModeLabel = null,
  onClearHighlight,
  isExpanded = false,
  onToggleExpand,
  onSelectGroupNode,
  onJumpToSubGroup,
  onInspectNode,
  onShowNodeLogs,
  onSelectEdge,
  onClearSelection,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(0.84);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [activeEdgeKinds, setActiveEdgeKinds] = useState<Set<GraphEdgeKind>>(
    () => new Set(EDGE_KINDS)
  );
  const [brokenEdgesOnly, setBrokenEdgesOnly] = useState(false);
  const [showAllEdgeLabels, setShowAllEdgeLabels] = useState(true);
  const [showSubGroups, setShowSubGroups] = useState(true);
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Set<string>>(() => new Set());

  // Map groupId -> subNodes
  const subByGroup = useMemo(() => {
    const map = new Map<string, GraphNodeItem[]>();
    for (const branch of subGroupBranches) {
      map.set(branch.groupId, branch.subNodes);
    }
    return map;
  }, [subGroupBranches]);

  const toggleGroupCollapse = useCallback((groupId: string) => {
    setCollapsedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }, []);

  // Compute radial coordinates for 8 Master Groups (inner ring) + their Sub-Groups (outer ring)
  const layout = useMemo(() => {
    const allGroups = view.nodes;
    const totalGroups = Math.max(1, allGroups.length);
    const groupNodes: PlacedRadialNode[] = [];
    const subNodes: PlacedRadialNode[] = [];
    const nodePosMap = new Map<string, PlacedRadialNode>();

    allGroups.forEach((group, idx) => {
      const matchesGroup = nodeMatchesFilter(group, searchQuery, issuesOnly, statusFilter);
      const rawSubs = subByGroup.get(group.id) ?? [];
      const matchingSubs = rawSubs.filter((sn) =>
        nodeMatchesFilter(sn, searchQuery, issuesOnly, statusFilter)
      );

      // Keep group visible if group itself matches OR any of its sub-groups matches the search
      const visible = matchesGroup || (searchQuery.trim().length > 0 && matchingSubs.length > 0);
      if (!visible) return;

      // Distribute groups evenly around full 360° starting from top-left (-112.5°)
      const angle = (idx / totalGroups) * Math.PI * 2 - Math.PI / 2 - Math.PI / 8;
      const gx = CX + Math.cos(angle) * GROUP_RX;
      const gy = CY + Math.sin(angle) * GROUP_RY;

      const placedGroup: PlacedRadialNode = {
        node: group,
        x: gx,
        y: gy,
        r: 25,
        angle,
        isSubGroup: false,
      };
      groupNodes.push(placedGroup);
      nodePosMap.set(group.id, placedGroup);

      // Place this group's sub-groups radially in its dedicated angular sector
      if (showSubGroups && !collapsedGroupIds.has(group.id)) {
        const subsToRender =
          statusFilter === 'all' && !issuesOnly && !searchQuery.trim()
            ? rawSubs
            : matchingSubs.length > 0
              ? matchingSubs
              : matchesGroup
                ? rawSubs
                : [];

        const sectorSpan = ((Math.PI * 2) / totalGroups) * 0.86;
        const count = subsToRender.length;
        subsToRender.forEach((sub, sIdx) => {
          const offsetFrac = count === 1 ? 0 : sIdx / (count - 1) - 0.5;
          const subAngle = angle + offsetFrac * sectorSpan;
          // Stagger alternating outer radii slightly so adjacent labels never collide
          const radialStagger = count >= 4 && sIdx % 2 === 1 ? 42 : 0;
          const sx = CX + Math.cos(subAngle) * (SUB_RX + radialStagger);
          const sy = CY + Math.sin(subAngle) * (SUB_RY + radialStagger * 0.72);

          const placedSub: PlacedRadialNode = {
            node: sub,
            x: sx,
            y: sy,
            r: 17,
            angle: subAngle,
            isSubGroup: true,
            parentGroupId: group.id,
          };
          subNodes.push(placedSub);
          nodePosMap.set(sub.id, placedSub);
        });
      }
    });

    // Interconnections between visible Level-1 master groups
    const visibleEdges = view.edges.filter((edge) => {
      if (!nodePosMap.has(edge.source) || !nodePosMap.has(edge.target)) return false;
      if (brokenEdgesOnly) return edge.health === 'error' || edge.health === 'warning';
      return activeEdgeKinds.has(edge.kind);
    });

    return { groupNodes, subNodes, nodePosMap, visibleEdges };
  }, [
    view.nodes,
    view.edges,
    subByGroup,
    searchQuery,
    issuesOnly,
    statusFilter,
    showSubGroups,
    collapsedGroupIds,
    brokenEdgesOnly,
    activeEdgeKinds,
  ]);

  const fitToView = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 100 || rect.height < 100) return;
    const scaleX = (rect.width - 28) / WORLD_W;
    const scaleY = (rect.height - 64) / WORLD_H;
    const nextZoom = Math.min(1.06, Math.max(0.45, Math.min(scaleX, scaleY)));
    const panX = (rect.width - WORLD_W * nextZoom) / 2;
    const panY = (rect.height - WORLD_H * nextZoom) / 2 - 6;
    setZoom(nextZoom);
    setPan({ x: panX, y: panY });
  }, []);

  useEffect(() => {
    fitToView();
  }, [fitToView, isExpanded, showSubGroups]);

  const handleZoomBy = (delta: number) => {
    setZoom((prev) => Math.min(1.7, Math.max(0.38, Number((prev + delta).toFixed(2)))));
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    handleZoomBy(e.deltaY < 0 ? 0.1 : -0.1);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('[data-graph-interactive="true"]')) return;
    setIsPanning(true);
    panStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isPanning) return;
    setPan({
      x: panStartRef.current.panX + (e.clientX - panStartRef.current.x),
      y: panStartRef.current.panY + (e.clientY - panStartRef.current.y),
    });
  };

  const handlePointerUp = () => setIsPanning(false);

  const toggleEdgeKind = (kind: GraphEdgeKind) => {
    setBrokenEdgesOnly(false);
    setActiveEdgeKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind) && next.size > 1) next.delete(kind);
      else next.add(kind);
      return next;
    });
  };

  const hoveredEdge = useMemo(
    () => (hoveredEdgeId ? view.edges.find((e) => e.id === hoveredEdgeId) ?? null : null),
    [hoveredEdgeId, view.edges]
  );

  // Determine overall hub health from Level-1 stats
  const hubStatus =
    view.stats.errorNodes > 0 || view.stats.brokenEdges > 0
      ? 'error'
      : view.stats.warningNodes > 0
        ? 'warning'
        : 'healthy';
  const hubRingColor =
    hubStatus === 'error' ? '#ef4444' : hubStatus === 'warning' ? '#eab308' : '#a855f7';

  // Node fill gradient color matching the luminous constellation style from the reference image
  const getNodeOrbColors = (status: GraphNodeItem['status']) => {
    if (status === 'error') {
      return { fill: 'url(#radial-orb-error)', stroke: '#f87171', glow: '#ef4444' };
    }
    if (status === 'warning') {
      return { fill: 'url(#radial-orb-warning)', stroke: '#facc15', glow: '#eab308' };
    }
    if (status === 'unknown') {
      return { fill: 'url(#radial-orb-unknown)', stroke: '#94a3b8', glow: '#64748b' };
    }
    // Healthy: crisp luminous mint-teal orb matching reference aesthetic
    return { fill: 'url(#radial-orb-healthy)', stroke: '#5eead4', glow: '#10b981' };
  };

  const hasExplicitHighlight = Boolean(highlightedNodeIds && highlightedNodeIds.size > 0);
  const allPlacedNodes = [...layout.groupNodes, ...layout.subNodes];
  const focusedNode = hoveredNodeId
    ? allPlacedNodes.find((p) => p.node.id === hoveredNodeId) ?? null
    : selectedNodeId
      ? allPlacedNodes.find((p) => p.node.id === selectedNodeId) ?? null
      : null;

  // Minimap geometry
  const miniW = 168;
  const miniH = 104;
  const miniScale = Math.min((miniW - 14) / WORLD_W, (miniH - 14) / WORLD_H);
  const miniOffsetX = (miniW - WORLD_W * miniScale) / 2;
  const miniOffsetY = (miniH - WORLD_H * miniScale) / 2;

  return (
    <div
      ref={containerRef}
      data-testid="swimlane-graph-canvas"
      data-layout-mode="radial"
      className={`relative flex-1 w-full rounded-xl border border-slate-800 bg-[#070b14] overflow-hidden select-none ${
        isExpanded ? 'min-h-[760px] h-[calc(100vh-145px)]' : 'min-h-[590px] h-[calc(100vh-250px)]'
      }`}
    >
      <style>{`
        @keyframes adminEdgeFlow {
          to { stroke-dashoffset: -24; }
        }
        .admin-edge-error-flow {
          animation: adminEdgeFlow 1.1s linear infinite;
        }
        @keyframes adminCriticalRingPulse {
          0%, 100% { opacity: 0.9; }
          50% { opacity: 0.28; }
        }
        .admin-status-critical-ring {
          animation: adminCriticalRingPulse 1.6s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .admin-edge-error-flow, .admin-status-critical-ring { animation: none; }
        }
      `}</style>

      <svg
        className={`w-full h-full block ${isPanning ? 'cursor-grabbing' : 'cursor-grab'}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onClick={() => onClearSelection()}
        role="region"
        aria-label="Central Hub Radial Architecture Overview"
      >
        <defs>
          <pattern id="radial-dot-grid" width="28" height="28" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="0.9" fill="#1e293b" opacity="0.55" />
          </pattern>

          {/* Central Hub Sunburst Gradient (Violet-Magenta core inspired by reference) */}
          <radialGradient id="central-hub-core" cx="45%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#f0abfc" />
            <stop offset="52%" stopColor="#a855f7" />
            <stop offset="100%" stopColor="#4f46e5" />
          </radialGradient>

          {/* Luminous Node Orb Gradients */}
          <radialGradient id="radial-orb-healthy" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#a7f3d0" />
            <stop offset="55%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#059669" />
          </radialGradient>
          <radialGradient id="radial-orb-warning" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="55%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#ca8a04" />
          </radialGradient>
          <radialGradient id="radial-orb-error" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#fecaca" />
            <stop offset="55%" stopColor="#f87171" />
            <stop offset="100%" stopColor="#dc2626" />
          </radialGradient>
          <radialGradient id="radial-orb-unknown" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#cbd5e1" />
            <stop offset="55%" stopColor="#64748b" />
            <stop offset="100%" stopColor="#334155" />
          </radialGradient>

          <filter id="radial-red-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="radial-hub-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect x={0} y={0} width="100%" height="100%" fill="url(#radial-dot-grid)" />

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* Subtle Concentric Orbital Guide Rings (Inner = Master Groups, Outer = Sub-Groups) */}
          <ellipse
            cx={CX}
            cy={CY}
            rx={GROUP_RX}
            ry={GROUP_RY}
            fill="none"
            stroke="#1e293b"
            strokeWidth={1}
            strokeDasharray="4 6"
            opacity={0.55}
          />
          {showSubGroups && (
            <ellipse
              cx={CX}
              cy={CY}
              rx={SUB_RX}
              ry={SUB_RY}
              fill="none"
              stroke="#1e293b"
              strokeWidth={1}
              strokeDasharray="2 8"
              opacity={0.42}
            />
          )}

          {/* 1. Central Hub -> Master Group Radial Spokes (with rotated dark relation labels like reference) */}
          {layout.groupNodes.map((gNode) => {
            const isErr = gNode.node.status === 'error';
            const isWarn = gNode.node.status === 'warning';
            const isHighlighted = !hasExplicitHighlight || highlightedNodeIds?.has(gNode.node.id);
            const spokeColor = isErr
              ? '#ef4444'
              : isWarn
                ? '#eab308'
                : 'rgba(148, 163, 184, 0.45)';
            const midX = CX + (gNode.x - CX) * 0.52;
            const midY = CY + (gNode.y - CY) * 0.52;
            const relLabel = GROUP_SPOKE_RELATION[gNode.node.id] || 'group';

            return (
              <g key={`hub-spoke-${gNode.node.id}`} opacity={isHighlighted ? 1 : 0.14}>
                <line
                  x1={CX}
                  y1={CY}
                  x2={gNode.x}
                  y2={gNode.y}
                  stroke={spokeColor}
                  strokeWidth={isErr ? 2 : 1.15}
                  strokeDasharray={isErr ? '5 4' : undefined}
                  className={isErr ? 'admin-edge-error-flow' : undefined}
                />
                {showAllEdgeLabels && (
                  <g transform={`translate(${midX}, ${midY})`}>
                    <rect
                      x={-31}
                      y={-8.5}
                      width={62}
                      height={17}
                      rx={4}
                      fill="#111827"
                      stroke={isErr ? 'rgba(239,68,68,0.6)' : 'rgba(148,163,184,0.28)'}
                      strokeWidth={0.8}
                    />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      fill={isErr ? '#fca5a5' : '#cbd5e1'}
                      fontSize={8.5}
                      fontWeight={600}
                      className="font-mono"
                    >
                      {relLabel}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* 2. Master Group -> Level-2 Sub-Group Spokes */}
          {layout.subNodes.map((sNode) => {
            const parent = sNode.parentGroupId ? layout.nodePosMap.get(sNode.parentGroupId) : null;
            if (!parent) return null;
            const isErr = sNode.node.status === 'error';
            const isWarn = sNode.node.status === 'warning';
            const spokeColor = isErr
              ? '#ef4444'
              : isWarn
                ? '#eab308'
                : 'rgba(148, 163, 184, 0.36)';
            const dimmed =
              hasExplicitHighlight &&
              !highlightedNodeIds?.has(sNode.node.id) &&
              !highlightedNodeIds?.has(parent.node.id);
            const midX = parent.x + (sNode.x - parent.x) * 0.54;
            const midY = parent.y + (sNode.y - parent.y) * 0.54;

            return (
              <g key={`sub-spoke-${sNode.node.id}`} opacity={dimmed ? 0.12 : 0.92}>
                <line
                  x1={parent.x}
                  y1={parent.y}
                  x2={sNode.x}
                  y2={sNode.y}
                  stroke={spokeColor}
                  strokeWidth={isErr ? 1.85 : 1}
                  strokeDasharray={isErr ? '5 3' : undefined}
                  className={isErr ? 'admin-edge-error-flow' : undefined}
                />
                {showAllEdgeLabels && (hoveredNodeId === sNode.node.id || hoveredNodeId === parent.node.id || isErr) && (
                  <g transform={`translate(${midX}, ${midY})`}>
                    <rect
                      x={-28}
                      y={-7.5}
                      width={56}
                      height={15}
                      rx={3.5}
                      fill="#0f172a"
                      stroke={isErr ? '#ef4444' : '#334155'}
                      strokeWidth={0.75}
                    />
                    <text
                      x={0}
                      y={2.8}
                      textAnchor="middle"
                      fill={isErr ? '#fca5a5' : '#94a3b8'}
                      fontSize={8}
                      className="font-mono"
                    >
                      {truncateText(sNode.node.statusText || 'sub-group', 10)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* 3. Multi-Color Group-to-Group Interconnections (Red when broken!) */}
          {layout.visibleEdges.map((edge, idx) => {
            const src = layout.nodePosMap.get(edge.source);
            const tgt = layout.nodePosMap.get(edge.target);
            if (!src || !tgt) return null;

            const isError = edge.health === 'error';
            const isWarn = edge.health === 'warning';
            const isSelected = selectedEdgeId === edge.id;
            const isHovered = hoveredEdgeId === edge.id;
            const isPathHighlighted = Boolean(highlightedEdgeIds?.has(edge.id));
            const baseColor = isError
              ? '#ef4444'
              : isPathHighlighted
                ? '#38bdf8'
                : EDGE_KIND_META[edge.kind].color;

            // Gentle outward quadratic curve so group interconnections stay clear of the central hub
            const mx = (src.x + tgt.x) / 2;
            const my = (src.y + tgt.y) / 2;
            const vx = mx - CX;
            const vy = my - CY;
            const vLen = Math.hypot(vx, vy) || 1;
            const curvePush = 52 + (idx % 3) * 18;
            const ctrlX = mx + (vx / vLen) * curvePush;
            const ctrlY = my + (vy / vLen) * curvePush;
            const pathD = `M ${src.x} ${src.y} Q ${ctrlX} ${ctrlY} ${tgt.x} ${tgt.y}`;
            const labelX = 0.25 * src.x + 0.5 * ctrlX + 0.25 * tgt.x;
            const labelY = 0.25 * src.y + 0.5 * ctrlY + 0.25 * tgt.y;

            const focusId = hoveredNodeId || selectedNodeId;
            const connectedToFocus =
              !focusId || edge.source === focusId || edge.target === focusId;

            const opacity = hasExplicitHighlight
              ? isPathHighlighted
                ? 1
                : 0.1
              : isSelected || isHovered || isError
                ? 0.96
                : connectedToFocus
                  ? 0.72
                  : 0.18;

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
                <path d={pathD} fill="none" stroke="transparent" strokeWidth={13} />
                <path
                  d={pathD}
                  fill="none"
                  stroke={baseColor}
                  strokeWidth={
                    isPathHighlighted || isSelected || isHovered
                      ? 3
                      : isError
                        ? 2.4
                        : isWarn
                          ? 1.9
                          : 1.5
                  }
                  strokeDasharray={isError ? '6 4' : isWarn ? '4 4' : undefined}
                  strokeLinecap="round"
                  opacity={opacity}
                  filter={isError ? 'url(#radial-red-glow)' : undefined}
                  className={isError || isPathHighlighted ? 'admin-edge-error-flow' : undefined}
                />

                {isError && (
                  <g transform={`translate(${labelX}, ${labelY})`}>
                    <rect
                      x={-28}
                      y={-9}
                      width={56}
                      height={18}
                      rx={9}
                      fill="#dc2626"
                      stroke="#fecaca"
                      strokeWidth={0.9}
                    />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={8.8}
                      fontWeight={700}
                      className="font-mono"
                    >
                      {edge.problemCount > 0 ? `${edge.problemCount} ERR` : 'FAULT'}
                    </text>
                  </g>
                )}

                {!isError && (isHovered || isSelected || isPathHighlighted) && (
                  <g transform={`translate(${labelX}, ${labelY})`}>
                    <rect
                      x={-52}
                      y={-9.5}
                      width={104}
                      height={19}
                      rx={5}
                      fill="#0f172a"
                      stroke={baseColor}
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      fill="#e2e8f0"
                      fontSize={9}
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

          {/* 4. Central SupremeAI Core Sunburst Hub */}
          <g
            transform={`translate(${CX}, ${CY})`}
            data-graph-interactive="true"
            data-testid="radial-central-hub"
            className="cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              setShowSubGroups((v) => !v);
            }}
          >
            <title>SupremeAI Control Plane — Click to toggle all sub-group branches</title>
            {/* Outer soft halo */}
            <circle
              r={46}
              fill="none"
              stroke={hubRingColor}
              strokeWidth={1.5}
              opacity={0.35}
              filter="url(#radial-hub-glow)"
            />
            {/* Scalloped / dashed sunburst gear ring inspired by reference center hub */}
            <circle
              r={36}
              fill="rgba(139, 92, 246, 0.12)"
              stroke={hubRingColor}
              strokeWidth={3}
              strokeDasharray="4 4"
            />
            {/* Core glowing violet-magenta orb */}
            <circle
              r={28}
              fill="url(#central-hub-core)"
              stroke="#e9d5ff"
              strokeWidth={1.6}
            />
            <text
              x={0}
              y={4}
              textAnchor="middle"
              fill="#ffffff"
              fontSize={12}
              fontWeight={800}
              className="font-mono"
            >
              SAI
            </text>

            {/* Expand/Collapse sub-groups mini badge on top-right of hub */}
            <g transform="translate(24, -22)">
              <circle r={9.5} fill="#1e293b" stroke="#818cf8" strokeWidth={1.4} />
              <text
                x={0}
                y={3.5}
                textAnchor="middle"
                fill="#e0e7ff"
                fontSize={11}
                fontWeight={800}
                className="font-mono"
              >
                {showSubGroups ? '−' : '+'}
              </text>
            </g>

            {/* Hub Title Plate directly below */}
            <g transform="translate(0, 48)">
              <rect
                x={-68}
                y={-11}
                width={136}
                height={22}
                rx={6}
                fill="#0d1424"
                stroke={hubRingColor}
                strokeWidth={1.2}
              />
              <text
                x={0}
                y={3.5}
                textAnchor="middle"
                fill="#f8fafc"
                fontSize={11}
                fontWeight={700}
              >
                SupremeAI Core
              </text>
            </g>
          </g>

          {/* 5. Inner Ring: 8 Master Group Circular Nodes */}
          {layout.groupNodes.map((gItem) => {
            const { node, x, y, r } = gItem;
            const orb = getNodeOrbColors(node.status);
            const overlayHealth = normalizeOverlayHealth(node.status);
            const isSelected = selectedNodeId === node.id;
            const isHovered = hoveredNodeId === node.id;
            const isPathNode = Boolean(highlightedNodeIds?.has(node.id));
            const dimmed = hasExplicitHighlight && !isPathNode;
            const subCount = (subByGroup.get(node.id) ?? []).length;
            const isCollapsed = collapsedGroupIds.has(node.id);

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
                opacity={dimmed ? 0.22 : 1}
                aria-label={`${node.title}, ${node.statusText}, ${node.summaryLine}`}
                className="cursor-pointer outline-none transition-opacity"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectGroupNode(node);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onInspectNode(node);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectGroupNode(node);
                  }
                }}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
              >
                {/* Selection / Hover Bounding Halo */}
                {(isSelected || isHovered || isPathNode) && (
                  <circle
                    r={r + 8}
                    fill="none"
                    stroke={isSelected || isPathNode ? '#38bdf8' : orb.stroke}
                    strokeWidth={2}
                    strokeDasharray={isSelected || isPathNode ? undefined : '4 3'}
                    opacity={0.95}
                  />
                )}

                {/* Luminous Circular Orb */}
                <circle
                  r={r}
                  fill={orb.fill}
                  stroke={isSelected ? '#38bdf8' : orb.stroke}
                  strokeWidth={node.status === 'error' ? 2.2 : 1.5}
                />

                {/* 2-Letter Monogram Inside Orb */}
                <text
                  x={0}
                  y={4.5}
                  textAnchor="middle"
                  fill="#041019"
                  fontSize={12.5}
                  fontWeight={800}
                  className="font-mono"
                >
                  {node.monogram}
                </text>

                {/* Status Icon Overlay (Top-Left of Orb) */}
                <NodeStatusIconOverlay
                  cx={-r * 0.76}
                  cy={-r * 0.72}
                  radius={7.5}
                  health={overlayHealth}
                  title={`${node.title} — ${node.statusText}`}
                  testId={`node-status-overlay-${node.id}`}
                />

                {/* Top-Right Sub-Group Count / Collapse Toggle Badge (just like reference node badge) */}
                <g
                  transform={`translate(${r * 0.78}, ${-r * 0.72})`}
                  data-testid={`toggle-group-branch-${node.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleGroupCollapse(node.id);
                  }}
                >
                  <title>
                    {isCollapsed
                      ? `Expand ${subCount} sub-groups`
                      : `Collapse ${subCount} sub-groups`}
                  </title>
                  <circle
                    r={9}
                    fill={node.incidentCount > 0 ? '#ef4444' : '#0f172a'}
                    stroke={node.incidentCount > 0 ? '#fecaca' : '#475569'}
                    strokeWidth={1.3}
                  />
                  <text
                    x={0}
                    y={3.2}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={9}
                    fontWeight={800}
                    className="font-mono"
                  >
                    {node.incidentCount > 0 ? node.incidentCount : isCollapsed ? '+' : subCount}
                  </text>
                </g>

                {/* Label Capsule Underneath Orb */}
                <g transform={`translate(0, ${r + 17})`}>
                  <rect
                    x={-68}
                    y={-10}
                    width={136}
                    height={20}
                    rx={5}
                    fill="#0b1222"
                    stroke={isSelected || isHovered ? '#38bdf8' : 'rgba(51, 65, 85, 0.9)'}
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={3.5}
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize={10.5}
                    fontWeight={700}
                  >
                    {truncateText(node.title, 19)}
                  </text>
                </g>

                {/* Compact 'Show Logs' Button Directly on Node Overlay */}
                <g
                  transform={`translate(0, ${r + 36})`}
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
                    x={-40}
                    y={-8.5}
                    width={80}
                    height={17}
                    rx={4.5}
                    fill={node.status === 'error' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(15, 23, 42, 0.92)'}
                    stroke={node.status === 'error' ? 'rgba(248, 113, 113, 0.7)' : 'rgba(56, 189, 248, 0.45)'}
                    strokeWidth={0.9}
                  />
                  <text
                    x={0}
                    y={3}
                    textAnchor="middle"
                    fill={node.status === 'error' ? '#fecaca' : '#7dd3fc'}
                    fontSize={8.5}
                    fontWeight={700}
                    className="font-mono"
                  >
                    Show Logs
                  </text>
                </g>
              </g>
            );
          })}

          {/* 6. Outer Ring: Direct-Jump Level-2 Sub-Group Nodes */}
          {layout.subNodes.map((sItem) => {
            const { node, x, y, r, parentGroupId } = sItem;
            const orb = getNodeOrbColors(node.status);
            const overlayHealth = normalizeOverlayHealth(node.status);
            const isSelected = selectedNodeId === node.id;
            const isHovered = hoveredNodeId === node.id;
            const isPathNode = Boolean(
              highlightedNodeIds?.has(node.id) ||
                (parentGroupId && highlightedNodeIds?.has(parentGroupId))
            );
            const dimmed = hasExplicitHighlight && !isPathNode;

            return (
              <g
                key={node.id}
                transform={`translate(${x}, ${y})`}
                data-graph-interactive="true"
                data-testid={`radial-subgroup-${node.id}`}
                data-node-status={node.status}
                role="button"
                tabIndex={0}
                opacity={dimmed ? 0.18 : 1}
                aria-label={`Jump directly to sub-group ${node.title}, ${node.statusText}`}
                className="cursor-pointer outline-none transition-opacity"
                onClick={(e) => {
                  e.stopPropagation();
                  if (parentGroupId) {
                    onJumpToSubGroup(parentGroupId, node);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onInspectNode(node);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (parentGroupId) onJumpToSubGroup(parentGroupId, node);
                  }
                }}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
              >
                {(isSelected || isHovered) && (
                  <circle
                    r={r + 6}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={1.8}
                    opacity={0.95}
                  />
                )}

                <circle
                  r={r}
                  fill={orb.fill}
                  stroke={isSelected || isHovered ? '#38bdf8' : orb.stroke}
                  strokeWidth={node.status === 'error' ? 2 : 1.25}
                />
                <text
                  x={0}
                  y={3.8}
                  textAnchor="middle"
                  fill="#041019"
                  fontSize={10}
                  fontWeight={800}
                  className="font-mono"
                >
                  {node.monogram}
                </text>

                {/* Status Icon Overlay on Sub-Group */}
                <NodeStatusIconOverlay
                  cx={-r * 0.78}
                  cy={-r * 0.72}
                  radius={6}
                  health={overlayHealth}
                  title={`${node.title} — ${node.statusText}`}
                  testId={`node-status-overlay-${node.id}`}
                />

                {/* Sub-Group Label */}
                <g transform={`translate(0, ${r + 14})`}>
                  <rect
                    x={-56}
                    y={-8.5}
                    width={112}
                    height={17}
                    rx={4}
                    fill="rgba(11, 18, 34, 0.94)"
                    stroke={isHovered ? '#38bdf8' : 'rgba(51, 65, 85, 0.75)'}
                    strokeWidth={0.85}
                  />
                  <text
                    x={0}
                    y={3}
                    textAnchor="middle"
                    fill="#e2e8f0"
                    fontSize={9.5}
                    fontWeight={600}
                  >
                    {truncateText(node.title, 17)}
                  </text>
                </g>

                {/* Sub-Group 'Show Logs' Mini Overlay Trigger */}
                <g
                  transform={`translate(0, ${r + 30})`}
                  data-testid={`node-show-logs-${node.id}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Show Logs for ${node.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onShowNodeLogs(node);
                  }}
                >
                  <title>Show latest system &amp; health logs for {node.title}</title>
                  <rect
                    x={-33}
                    y={-7}
                    width={66}
                    height={14}
                    rx={3.5}
                    fill="rgba(15, 23, 42, 0.9)"
                    stroke="rgba(56, 189, 248, 0.4)"
                    strokeWidth={0.75}
                  />
                  <text
                    x={0}
                    y={2.5}
                    textAnchor="middle"
                    fill="#7dd3fc"
                    fontSize={7.8}
                    fontWeight={700}
                    className="font-mono"
                  >
                    Show Logs
                  </text>
                </g>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Active Path / Blast Radius Highlight Banner */}
      {highlightModeLabel && (
        <div
          data-testid="graph-highlight-banner"
          className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-sky-950/95 border border-sky-500/60 text-xs text-sky-100 shadow-lg"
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

      {/* Focused Node Quick-Action Bar (Top-Left contextual HUD inspired by reference toolbar) */}
      {focusedNode && !hoveredEdge && (
        <div
          data-testid="radial-node-hud"
          className="absolute top-3 left-3 z-10 max-w-md px-3 py-2 rounded-lg bg-[#0d1527]/95 border border-slate-700/90 shadow-xl space-y-1.5"
        >
          <div className="flex items-center gap-2 text-xs">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: NODE_STATUS_STYLE[focusedNode.node.status].dot }}
            />
            <span className="font-bold text-white truncate">{focusedNode.node.title}</span>
            <span className="font-mono text-[10px] text-slate-400">
              {focusedNode.isSubGroup ? 'Sub-Group · Direct L3 Jump' : 'Master Group · L2'}
            </span>
          </div>
          <p className="text-[11px] text-slate-300 truncate">{focusedNode.node.summaryLine}</p>
          <div className="flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => onShowNodeLogs(focusedNode.node)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-sky-500/20 border border-sky-500/50 text-sky-200 hover:bg-sky-500/30 whitespace-nowrap shrink-0"
            >
              <Terminal className="w-3 h-3" />
              Show Logs
            </button>
            <button
              type="button"
              onClick={() =>
                focusedNode.isSubGroup && focusedNode.parentGroupId
                  ? onJumpToSubGroup(focusedNode.parentGroupId, focusedNode.node)
                  : onSelectGroupNode(focusedNode.node)
              }
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <GitFork className="w-3 h-3" />
              {focusedNode.isSubGroup ? 'Open Sub-Group' : 'Open Group'}
            </button>
            <button
              type="button"
              onClick={() => onInspectNode(focusedNode.node)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Eye className="w-3 h-3" />
              Inspect
            </button>
          </div>
        </div>
      )}

      {/* Hovered Edge Live Callout */}
      {hoveredEdge && (
        <div className="absolute top-3 left-3 z-10 max-w-md px-3 py-2 rounded-lg bg-slate-950/95 border border-slate-700/90 shadow-xl pointer-events-none">
          <div className="flex items-center gap-2 text-xs">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor:
                  hoveredEdge.health === 'error'
                    ? '#ef4444'
                    : EDGE_KIND_META[hoveredEdge.kind].color,
              }}
            />
            <span className="font-semibold text-slate-100">{hoveredEdge.label}</span>
            <span className="font-mono text-[11px] text-slate-400">{hoveredEdge.metricText}</span>
          </div>
          {hoveredEdge.problemReason && (
            <p className="mt-1 text-[11px] text-red-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-400" />
              <span>{hoveredEdge.problemReason}</span>
            </p>
          )}
        </div>
      )}

      {/* Empty Filter State */}
      {layout.groupNodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="px-4 py-3 rounded-lg bg-slate-900/95 border border-slate-700 text-xs text-slate-300">
            No nodes match the current filter. Clear search or reset status filters.
          </div>
        </div>
      )}

      {/* Top-Right Compact Controls (Sub-Groups toggle, Labels toggle, Expand) */}
      <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10">
        <button
          type="button"
          data-testid="toggle-radial-subgroups-btn"
          aria-pressed={showSubGroups}
          onClick={() => setShowSubGroups((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono border whitespace-nowrap shrink-0 transition-colors ${
            showSubGroups
              ? 'bg-violet-500/20 border-violet-500/50 text-violet-200'
              : 'bg-slate-900/90 border-slate-700/80 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Sub-Groups
        </button>
        <button
          type="button"
          data-testid="toggle-edge-labels-btn"
          aria-pressed={showAllEdgeLabels}
          onClick={() => setShowAllEdgeLabels((v) => !v)}
          aria-label="Toggle edge labels"
          title={showAllEdgeLabels ? 'Hide spoke labels' : 'Show spoke labels'}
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

      {/* Bottom-Left Multi-Color Interconnections Legend */}
      <div
        data-testid="graph-edge-legend"
        className="absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-950/90 border border-slate-800 backdrop-blur-sm max-w-[calc(100%-210px)]"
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

      {/* Bottom-Right Reference-Style Constellation Minimap + Zoom Controls */}
      <div
        data-testid="graph-minimap"
        className="hidden sm:flex flex-col absolute bottom-3 right-3 z-10 rounded-xl bg-[#0b101d]/95 border border-slate-800 shadow-xl overflow-hidden"
      >
        <svg width={miniW} height={miniH} className="block" aria-label="Constellation minimap">
          {/* Spokes */}
          {layout.groupNodes.map((g) => (
            <line
              key={`m-hub-${g.node.id}`}
              x1={miniOffsetX + CX * miniScale}
              y1={miniOffsetY + CY * miniScale}
              x2={miniOffsetX + g.x * miniScale}
              y2={miniOffsetY + g.y * miniScale}
              stroke="#334155"
              strokeWidth={0.8}
            />
          ))}
          {layout.visibleEdges
            .filter((e) => e.health === 'error')
            .map((e) => {
              const s = layout.nodePosMap.get(e.source);
              const t = layout.nodePosMap.get(e.target);
              if (!s || !t) return null;
              return (
                <line
                  key={`m-err-${e.id}`}
                  x1={miniOffsetX + s.x * miniScale}
                  y1={miniOffsetY + s.y * miniScale}
                  x2={miniOffsetX + t.x * miniScale}
                  y2={miniOffsetY + t.y * miniScale}
                  stroke="#ef4444"
                  strokeWidth={1.1}
                />
              );
            })}
          {/* Center Hub dot */}
          <circle
            cx={miniOffsetX + CX * miniScale}
            cy={miniOffsetY + CY * miniScale}
            r={3.2}
            fill="#a855f7"
          />
          {/* Group & Sub-Group dots */}
          {allPlacedNodes.map((p) => (
            <circle
              key={`m-node-${p.node.id}`}
              cx={miniOffsetX + p.x * miniScale}
              cy={miniOffsetY + p.y * miniScale}
              r={p.isSubGroup ? 1.8 : 2.8}
              fill={NODE_STATUS_STYLE[p.node.status].dot}
            />
          ))}
        </svg>
        <div className="flex items-center justify-between gap-1 px-2 py-1 border-t border-slate-800 bg-[#080d18] text-slate-300">
          <button
            type="button"
            onClick={() => handleZoomBy(-0.12)}
            aria-label="Zoom out"
            className="p-1 rounded hover:bg-slate-800"
          >
            <Minus className="w-3 h-3" />
          </button>
          <span className="text-[10px] font-mono tabular-nums text-slate-300">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => handleZoomBy(0.12)}
            aria-label="Zoom in"
            className="p-1 rounded hover:bg-slate-800"
          >
            <Plus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={fitToView}
            aria-label="Fit constellation to view"
            title="Fit to view"
            className="p-1 rounded hover:bg-slate-800"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
