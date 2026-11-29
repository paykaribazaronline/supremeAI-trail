"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GraphEdge, GraphNode } from "@/lib/graph-types";

export const STATUS_COLOR: Record<string, string> = {
  healthy: "#34d399",
  degraded: "#fbbf24",
  down: "#fb7185",
  unknown: "#94a3b8",
};

export const STATUS_LABEL: Record<string, string> = {
  healthy: "Healthy",
  degraded: "Degraded",
  down: "Down",
  unknown: "Unverified",
};

const WIDTH = 1180;
const HEIGHT = 700;

type Positioned = {
  node: GraphNode;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  pinned: boolean;
};

function radiusFor(node: GraphNode, degree: number): number {
  const base =
    node.tier === "core" ? 27 : node.tier === "platform" ? 20 : node.tier === "edge" ? 17 : 15;
  return base + Math.min(6, degree * 0.9);
}

function ringFor(tier: string): number {
  switch (tier) {
    case "core":
      return 0;
    case "platform":
      return 1;
    case "integration":
      return 2;
    default:
      return 3;
  }
}

function computeLayout(nodes: GraphNode[], edges: GraphEdge[]): Positioned[] {
  const degree = new Map<string, number>();
  for (const edge of edges) {
    degree.set(edge.sourceId, (degree.get(edge.sourceId) ?? 0) + 1);
    degree.set(edge.targetId, (degree.get(edge.targetId) ?? 0) + 1);
  }

  const buckets = new Map<number, GraphNode[]>();
  for (const node of nodes) {
    const ring = ringFor(node.tier);
    buckets.set(ring, [...(buckets.get(ring) ?? []), node]);
  }

  const cx = WIDTH / 2;
  const cy = HEIGHT / 2;
  const ringRadii = [0, 0.29, 0.62, 0.92];
  const positioned: Positioned[] = [];

  for (const [ring, bucket] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) {
    bucket.sort((a, b) => a.name.localeCompare(b.name));
    bucket.forEach((node, index) => {
      const spread = ringRadii[ring] ?? 0.9;
      const angle = ring === 0 ? (index / Math.max(1, bucket.length)) * Math.PI * 2 + 0.4 : (index / bucket.length) * Math.PI * 2 + ring * 0.55;
      const rx = spread * (WIDTH / 2 - 90);
      const ry = spread * (HEIGHT / 2 - 80);
      const jitter = 1 + ((index * 37 + node.id.length * 11) % 13) / 100;
      positioned.push({
        node,
        x: cx + Math.cos(angle) * rx * jitter,
        y: cy + Math.sin(angle) * ry * jitter,
        vx: 0,
        vy: 0,
        radius: radiusFor(node, degree.get(node.id) ?? 0),
        pinned: false,
      });
    });
  }

  const index = new Map(positioned.map((p) => [p.node.id, p]));
  const springs = edges
    .map((edge) => ({ a: index.get(edge.sourceId), b: index.get(edge.targetId), critical: edge.criticality === "critical" }))
    .filter((spring): spring is { a: Positioned; b: Positioned; critical: boolean } => Boolean(spring.a && spring.b));

  for (let step = 0; step < 420; step += 1) {
    const cooling = 1 - step / 480;

    for (let i = 0; i < positioned.length; i += 1) {
      for (let j = i + 1; j < positioned.length; j += 1) {
        const a = positioned[i];
        const b = positioned[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const distanceSq = Math.max(120, dx * dx + dy * dy);
        const distance = Math.sqrt(distanceSq);
        const force = 5200 / distanceSq;
        dx /= distance;
        dy /= distance;
        a.vx -= dx * force;
        a.vy -= dy * force;
        b.vx += dx * force;
        b.vy += dy * force;
        const minDistance = a.radius + b.radius + 44;
        if (distance < minDistance) {
          const push = (minDistance - distance) * 0.18;
          a.vx -= dx * push;
          a.vy -= dy * push;
          b.vx += dx * push;
          b.vy += dy * push;
        }
      }
    }

    for (const spring of springs) {
      const dx = spring.b.x - spring.a.x;
      const dy = spring.b.y - spring.a.y;
      const distance = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const targetLength = spring.critical ? 168 : 214;
      const force = (distance - targetLength) * (spring.critical ? 0.021 : 0.013);
      const ux = dx / distance;
      const uy = dy / distance;
      spring.a.vx += ux * force;
      spring.a.vy += uy * force;
      spring.b.vx -= ux * force;
      spring.b.vy -= uy * force;
    }

    for (const point of positioned) {
      if (point.pinned) continue;
      const targetRing = ringRadii[ringFor(point.node.tier)] ?? 0.9;
      const targetRadius = targetRing * (WIDTH / 2 - 110);
      const distance = Math.max(1, Math.hypot(point.x - cx, point.y - cy));
      const pull = (distance - targetRadius) * 0.0075;
      point.vx -= ((point.x - cx) / distance) * pull;
      point.vy -= ((point.y - cy) / distance) * pull;
      point.vx -= (point.x - cx) * 0.0026;
      point.vy -= (point.y - cy) * 0.0026;

      point.vx *= 0.82;
      point.vy *= 0.82;
      point.x = Math.min(WIDTH - point.radius - 24, Math.max(point.radius + 24, point.x + point.vx * cooling * 9));
      point.y = Math.min(HEIGHT - point.radius - 40, Math.max(point.radius + 24, point.y + point.vy * cooling * 9));
    }
  }

  return positioned;
}

type Props = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  hoveredId?: string | null;
  issueOnly: boolean;
  kindFilter: string;
  query: string;
  onHoverChange?: (id: string | null) => void;
};

export default function GraphCanvas({
  nodes,
  edges,
  selectedId,
  onSelect,
  issueOnly,
  kindFilter,
  query,
  onHoverChange,
}: Props) {
  const baseLayout = useMemo(() => computeLayout(nodes, edges), [nodes, edges]);
  const [overrides, setOverrides] = useState<Record<string, { x: number; y: number }>>({});
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hovered, setHovered] = useState<string | null>(null);
  const [edgeFocus, setEdgeFocus] = useState<GraphEdge | null>(null);
  const [dragging, setDragging] = useState<{ id: string; pointerId: number } | null>(null);
  const [panning, setPanning] = useState<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const layout = useMemo(
    () =>
      baseLayout.map((point) => {
        const override = overrides[point.node.id];
        return override ? { ...point, x: override.x, y: override.y } : point;
      }),
    [baseLayout, overrides],
  );

  const select = useCallback(
    (id: string) => {
      setEdgeFocus(null);
      onSelect(id);
    },
    [onSelect],
  );

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom((current) => Math.min(2.1, Math.max(0.55, current * (event.deltaY > 0 ? 0.92 : 1.08))));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  const neighbourIds = useMemo(() => {
    const active = selectedId ?? hovered;
    if (!active) return null;
    const set = new Set<string>([active]);
    for (const edge of edges) {
      if (edge.sourceId === active) set.add(edge.targetId);
      if (edge.targetId === active) set.add(edge.sourceId);
    }
    return set;
  }, [selectedId, hovered, edges]);

  const positionById = useMemo(() => new Map(layout.map((p) => [p.node.id, p])), [layout]);

  const matches = useCallback(
    (node: GraphNode) => {
      if (issueOnly && node.status === "healthy") return false;
      if (kindFilter !== "all" && node.kind !== kindFilter) return false;
      if (query.trim()) {
        const needle = query.trim().toLowerCase();
        const haystack = `${node.name} ${node.id} ${node.provider ?? ""} ${node.tags.join(" ")} ${node.owner ?? ""}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    },
    [issueOnly, kindFilter, query],
  );

  const visualState = useCallback(
    (node: GraphNode) => {
      const base = matches(node) ? 1 : 0.16;
      if (!neighbourIds) return base;
      return neighbourIds.has(node.id) ? base : base * 0.28;
    },
    [matches, neighbourIds],
  );

  const hoveredNode = hovered ? positionById.get(hovered)?.node ?? null : null;

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const scaleX = WIDTH / rect.width;
    const scaleY = HEIGHT / rect.height;

    if (dragging) {
      const x = (event.clientX - rect.left) * scaleX;
      const y = (event.clientY - rect.top) * scaleY;
      setOverrides((current) => ({ ...current, [dragging.id]: { x, y } }));
      return;
    }
    if (panning) {
      setPan({
        x: panning.originX + (event.clientX - panning.startX) / rect.width * WIDTH,
        y: panning.originY + (event.clientY - panning.startY) / rect.height * HEIGHT,
      });
    }
  };

  const handlePointerUp = () => {
    setDragging(null);
    setPanning(null);
  };

  const focusSelected = () => {
    const point = selectedId ? positionById.get(selectedId) : null;
    if (!point) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const nextZoom = 1.35;
    setZoom(nextZoom);
    setPan({
      x: (WIDTH / 2 - point.x) * nextZoom,
      y: (HEIGHT / 2 - point.y) * nextZoom,
    });
  };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#070b14]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(56,189,248,0.10),transparent_62%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.16] [background-image:linear-gradient(to_right,rgba(148,163,184,0.35)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.35)_1px,transparent_1px)] [background-size:48px_48px]" />

      <div className="pointer-events-none absolute left-4 top-4 z-10 flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-emerald-300">
          {nodes.length} nodes · {edges.length} edges
        </span>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-300">
          {Math.round(zoom * 100)}% zoom
        </span>
        {neighbourIds && selectedId ? (
          <span className="rounded-full border border-sky-400/30 bg-sky-400/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-sky-200">
            blame path · {neighbourIds.size - 1} linked
          </span>
        ) : null}
      </div>

      <div className="absolute right-4 top-4 z-10 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.1, z * 1.15))}
          className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-sm text-slate-300 transition hover:border-sky-400/40 hover:text-white"
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.55, z * 0.87))}
          className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-sm text-slate-300 transition hover:border-sky-400/40 hover:text-white"
          aria-label="Zoom out"
        >
          −
        </button>
        <button
          type="button"
          onClick={focusSelected}
          className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-300 transition hover:border-sky-400/40 hover:text-white"
        >
          {selectedId ? "Center node" : "Fit graph"}
        </button>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="relative block h-[540px] w-full cursor-grab touch-none select-none active:cursor-grabbing lg:h-[600px]"
        role="application"
        aria-label="Live SupremeAI service topology graph"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          setEdgeFocus(null);
          setPanning({
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originX: pan.x,
            originY: pan.y,
          });
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        <defs>
          <radialGradient id="node-core" cx="35%" cy="25%">
            <stop offset="0%" stopColor="#1e3a5f" />
            <stop offset="100%" stopColor="#0b1424" />
          </radialGradient>
          <radialGradient id="node-surface" cx="35%" cy="25%">
            <stop offset="0%" stopColor="#151f31" />
            <stop offset="100%" stopColor="#0a101c" />
          </radialGradient>
          <filter id="glow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
          </marker>
          <marker id="arrow-live" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#38bdf8" />
          </marker>
        </defs>

        <g transform={`translate(${pan.x} ${pan.y}) translate(${WIDTH / 2} ${HEIGHT / 2}) scale(${zoom}) translate(${-WIDTH / 2} ${-HEIGHT / 2})`}>
          <g>
            {edges.map((edge) => {
              const source = positionById.get(edge.sourceId);
              const target = positionById.get(edge.targetId);
              if (!source || !target) return null;
              const sourceDim = visualState(source.node) < 0.3;
              const targetDim = visualState(target.node) < 0.3;
              if (sourceDim && targetDim) return null;

              const dx = target.x - source.x;
              const dy = target.y - source.y;
              const distance = Math.max(1, Math.hypot(dx, dy));
              const mx = (source.x + target.x) / 2;
              const my = (source.y + target.y) / 2;
              const curve = Math.min(46, distance * 0.12);
              const cxCurve = mx - (dy / distance) * curve;
              const cyCurve = my + (dx / distance) * curve;
              const highlighted = neighbourIds && (edge.sourceId === selectedId || edge.targetId === selectedId);

              const path = `M ${source.x} ${source.y} Q ${cxCurve} ${cyCurve} ${target.x} ${target.y}`;
              return (
                <g
                  key={`${edge.id}-${edge.sourceId}-${edge.targetId}`}
                  className="cursor-pointer"
                  onClick={(event) => {
                    event.stopPropagation();
                    setEdgeFocus(edge);
                  }}
                >
                  <path d={path} fill="none" stroke="transparent" strokeWidth={14} />
                  <path
                    d={path}
                    fill="none"
                    stroke={
                      highlighted || edgeFocus?.id === edge.id
                        ? "#38bdf8"
                        : edge.provenance === "live"
                          ? "#38bdf8"
                          : edge.criticality === "critical"
                            ? "#7dd3fc"
                            : "#475569"
                    }
                    strokeOpacity={highlighted || edgeFocus?.id === edge.id ? 0.95 : sourceDim || targetDim ? 0.1 : edge.criticality === "critical" ? 0.4 : 0.26}
                    strokeWidth={highlighted || edgeFocus?.id === edge.id ? 2 : edge.criticality === "critical" ? 1.35 : 1}
                    strokeDasharray={edge.provenance === "live" ? "5 5" : edge.criticality === "critical" ? "1 0" : "4 4"}
                    markerEnd={edge.provenance === "live" || highlighted ? "url(#arrow-live)" : "url(#arrow)"}
                    style={{ pointerEvents: "none" }}
                  >
                    {edge.criticality === "critical" && !highlighted ? (
                      <animate attributeName="stroke-dashoffset" from="18" to="0" dur="1.6s" repeatCount="indefinite" />
                    ) : null}
                  </path>
                </g>
              );
            })}
          </g>

          {layout.map((point) => {
            const opacity = visualState(point.node);
            const color = STATUS_COLOR[point.node.status] ?? STATUS_COLOR.unknown;
            const isSelected = selectedId === point.node.id;
            const isHovered = hovered === point.node.id;
            const isNeighbour = neighbourIds?.has(point.node.id) && !isSelected;
            const showLabel = point.node.tier !== "integration" || isSelected || isHovered || zoom > 1.25;
            const initial = point.node.name
              .replace(/[^A-Za-z0-9 ]/g, "")
              .split(/\s+/)
              .slice(0, 2)
              .map((word) => word[0])
              .join("")
              .toUpperCase();

            return (
              <g
                key={point.node.id}
                transform={`translate(${point.x} ${point.y})`}
                style={{ opacity, transition: "opacity 180ms ease" }}
                className="cursor-pointer outline-none"
                role="button"
                tabIndex={0}
                aria-label={`${point.node.name} — ${STATUS_LABEL[point.node.status] ?? point.node.status}`}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  setDragging({ id: point.node.id, pointerId: event.pointerId });
                }}
                onClick={(event) => {
                  event.stopPropagation();
                  select(point.node.id);
                }}
                onDoubleClick={() => {
                  select(point.node.id);
                }}
                onPointerEnter={() => {
                  setHovered(point.node.id);
                  onHoverChange?.(point.node.id);
                }}
                onPointerLeave={() => {
                  setHovered(null);
                  onHoverChange?.(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    select(point.node.id);
                  }
                }}
              >
                {(point.node.status === "degraded" || point.node.status === "down") && (
                  <circle r={point.radius + 10} fill="none" stroke={color} strokeWidth="1.5" opacity="0.5">
                    <animate attributeName="r" values={`${point.radius + 6};${point.radius + 22};${point.radius + 6}`} dur="2.6s" repeatCount="indefinite" />
                    <animate attributeName="opacity" values="0.55;0;0.55" dur="2.6s" repeatCount="indefinite" />
                  </circle>
                )}
                {isSelected && (
                  <circle r={point.radius + 7} fill="none" stroke="#e2e8f0" strokeWidth="1.2" strokeDasharray="3 4">
                    <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="16s" repeatCount="indefinite" />
                  </circle>
                )}
                <circle r={point.radius + 4} fill={color} opacity={isSelected || isHovered || isNeighbour ? 0.22 : 0.1} filter="url(#glow)" />
                <circle
                  r={point.radius}
                  fill={point.node.tier === "core" ? "url(#node-core)" : "url(#node-surface)"}
                  stroke={color}
                  strokeWidth={isSelected ? 2.4 : isHovered ? 1.8 : 1.2}
                  strokeOpacity={isSelected || isHovered ? 1 : 0.72}
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={point.radius > 22 ? 12 : 9.5}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  letterSpacing="0.06em"
                  fill={isSelected || isHovered ? "#f8fafc" : "#cbd5e1"}
                  style={{ pointerEvents: "none" }}
                >
                  {initial}
                </text>
                <circle cx={point.radius * 0.72} cy={-point.radius * 0.72} r={3.2} fill={color} stroke="#050810" strokeWidth="1" />
                {point.node.incidentCount > 0 && (
                  <g transform={`translate(${point.radius * 0.78} ${point.radius * 0.66})`}>
                    <circle r="8" fill="#fb7185" stroke="#050810" strokeWidth="1.4" />
                    <text textAnchor="middle" dominantBaseline="central" fontSize="8.5" fontWeight="700" fill="#0b0f19" style={{ pointerEvents: "none" }}>
                      {point.node.incidentCount}
                    </text>
                  </g>
                )}
                {point.node.protectedCapabilityCount > 0 && (
                  <g transform={`translate(${-point.radius * 0.8} ${point.radius * 0.66})`}>
                    <circle r="6.5" fill="#fbbf24" opacity="0.9" stroke="#050810" strokeWidth="1.2" />
                    <text textAnchor="middle" dominantBaseline="central" fontSize="7" fontWeight="700" fill="#0b0f19" style={{ pointerEvents: "none" }}>
                      🔒
                    </text>
                  </g>
                )}
                {showLabel && (
                  <text
                    y={point.radius + 17}
                    textAnchor="middle"
                    fontSize={isSelected ? 11.5 : 10}
                    fontFamily="ui-sans-serif, system-ui, sans-serif"
                    fontWeight={isSelected ? 600 : 500}
                    fill={isSelected ? "#f8fafc" : "#94a3b8"}
                    stroke="#050810"
                    strokeWidth="3"
                    paintOrder="stroke"
                    style={{ pointerEvents: "none" }}
                  >
                    {point.node.name}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      <div className="pointer-events-none absolute bottom-3 left-4 flex flex-wrap items-center gap-3 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
        {Object.entries(STATUS_LABEL).map(([key, label]) => (
          <span key={key} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_COLOR[key] }} />
            {label}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="h-px w-5 border-t border-dashed border-sky-400" />
          Live edge
        </span>
      </div>

      {edgeFocus ? (
        (() => {
          const sourceNode = nodes.find((node) => node.id === edgeFocus.sourceId);
          const targetNode = nodes.find((node) => node.id === edgeFocus.targetId);
          return (
            <div className="absolute bottom-3 right-4 w-[290px] rounded-xl border border-sky-400/25 bg-[#0b1220]/95 p-3 shadow-2xl backdrop-blur">
              <div className="flex items-start justify-between gap-2">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-sky-300">dependency edge · {edgeFocus.provenance}</p>
                <button type="button" onClick={() => setEdgeFocus(null)} className="text-[11px] text-slate-500 hover:text-white">✕</button>
              </div>
              <p className="mt-1.5 text-[11.5px] font-medium text-white">
                {sourceNode?.name ?? edgeFocus.sourceId} <span className="text-sky-300">→</span> {targetNode?.name ?? edgeFocus.targetId}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-slate-300">
                  {edgeFocus.relation.replace(/_/g, " ")}
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                    edgeFocus.criticality === "critical"
                      ? "border-rose-400/30 bg-rose-400/10 text-rose-300"
                      : "border-white/10 bg-white/5 text-slate-400"
                  }`}
                >
                  {edgeFocus.criticality}
                </span>
                {edgeFocus.protocol ? (
                  <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">{edgeFocus.protocol}</span>
                ) : null}
              </div>
              {edgeFocus.note ? <p className="mt-2 text-[10.5px] leading-relaxed text-slate-400">{edgeFocus.note}</p> : null}
              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => select(edgeFocus.sourceId)}
                  className="flex-1 rounded border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-slate-300 transition hover:text-white"
                >
                  Inspect source
                </button>
                <button
                  type="button"
                  onClick={() => select(edgeFocus.targetId)}
                  className="flex-1 rounded border border-sky-400/30 bg-sky-400/10 px-2 py-1 text-[10px] text-sky-200 transition hover:bg-sky-400/20"
                >
                  Inspect target
                </button>
              </div>
            </div>
          );
        })()
      ) : hoveredNode ? (
        <div className="pointer-events-none absolute bottom-3 right-4 w-60 rounded-xl border border-white/10 bg-[#0b1220]/95 p-3 shadow-2xl backdrop-blur">
          <p className="text-[11px] font-semibold text-white">{hoveredNode.name}</p>
          <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">
            {hoveredNode.kind} · {hoveredNode.tier}
          </p>
          <div className="mt-2 flex items-center justify-between font-mono text-[10px]">
            <span style={{ color: STATUS_COLOR[hoveredNode.status] }}>{STATUS_LABEL[hoveredNode.status]}</span>
            <span className="text-slate-400">{hoveredNode.latencyMs ?? "—"} ms</span>
          </div>
          <p className="mt-2 text-[10px] text-sky-300/90">Click to inspect & act →</p>
        </div>
      ) : null}
    </div>
  );
}
