"use client";

import type { ReactNode } from "react";

export const STATUS_STYLE: Record<string, { dot: string; text: string; chip: string; label: string }> = {
  healthy: {
    dot: "bg-emerald-400",
    text: "text-emerald-300",
    chip: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
    label: "Healthy",
  },
  degraded: {
    dot: "bg-amber-400",
    text: "text-amber-300",
    chip: "border-amber-400/30 bg-amber-400/10 text-amber-300",
    label: "Degraded",
  },
  down: {
    dot: "bg-rose-400",
    text: "text-rose-300",
    chip: "border-rose-400/30 bg-rose-400/10 text-rose-300",
    label: "Down",
  },
  unknown: {
    dot: "bg-slate-400",
    text: "text-slate-300",
    chip: "border-slate-400/30 bg-slate-400/10 text-slate-300",
    label: "Unverified",
  },
};

export const SEVERITY_STYLE: Record<string, string> = {
  sev1: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  sev2: "border-orange-400/40 bg-orange-400/15 text-orange-300",
  sev3: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  sev4: "border-sky-400/40 bg-sky-400/10 text-sky-300",
};

export const INCIDENT_STATUS_STYLE: Record<string, string> = {
  open: "border-rose-400/30 bg-rose-400/10 text-rose-300",
  investigating: "border-amber-400/30 bg-amber-400/10 text-amber-300",
  mitigated: "border-sky-400/30 bg-sky-400/10 text-sky-300",
  resolved: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
};

export function StatusPill({ status, className = "" }: { status: string; className?: string }) {
  const style = STATUS_STYLE[status] ?? STATUS_STYLE.unknown;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${style.chip} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
}

export function RiskPill({ risk }: { risk: string }) {
  const tone =
    risk === "R3"
      ? "border-rose-400/40 bg-rose-400/10 text-rose-300"
      : risk === "R2"
        ? "border-orange-400/40 bg-orange-400/10 text-orange-300"
        : risk === "R1"
          ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
          : "border-slate-400/30 bg-slate-400/10 text-slate-300";
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${tone}`}>
      {risk}
    </span>
  );
}

export function Chip({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "sky" | "emerald" | "amber" }) {
  const map = {
    slate: "border-white/10 bg-white/5 text-slate-300",
    sky: "border-sky-400/30 bg-sky-400/10 text-sky-300",
    emerald: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
    amber: "border-amber-400/30 bg-amber-400/10 text-amber-300",
  } as const;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${map[tone]}`}>
      {children}
    </span>
  );
}

export function timeAgo(iso: string | null): string {
  if (!iso) return "never";
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return "unknown";
  const seconds = Math.max(0, Math.floor(diff / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function clockTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function LatencySparkline({
  samples,
  color = "#38bdf8",
  height = 46,
}: {
  samples: Array<{ latencyMs: number | null; capturedAt: string }>;
  color?: string;
  height?: number;
}) {
  const points = samples.filter((s) => typeof s.latencyMs === "number") as Array<{ latencyMs: number; capturedAt: string }>;
  if (points.length < 2) {
    return (
      <div className="flex h-[46px] items-center justify-center rounded-lg border border-dashed border-white/10 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">
        no probe history yet
      </div>
    );
  }
  const width = 260;
  const max = Math.max(...points.map((p) => p.latencyMs));
  const min = Math.min(...points.map((p) => p.latencyMs));
  const span = Math.max(1, max - min);
  const coords = points.map((point, index) => {
    const x = (index / (points.length - 1)) * width;
    const y = height - ((point.latencyMs - min) / span) * (height - 10) - 4;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-[46px] w-full" preserveAspectRatio="none" aria-label="Latency history">
      <defs>
        <linearGradient id={`spark-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,${height} ${coords.join(" ")} ${width},${height}`} fill={`url(#spark-${color.replace("#", "")})`} />
      <polyline points={coords.join(" ")} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function HealthBar({ stats }: { stats: { healthy: number; degraded: number; down: number; unknown: number; total: number } }) {
  const total = Math.max(1, stats.total);
  const segments = [
    { key: "healthy", value: stats.healthy, color: "bg-emerald-400" },
    { key: "degraded", value: stats.degraded, color: "bg-amber-400" },
    { key: "down", value: stats.down, color: "bg-rose-400" },
    { key: "unknown", value: stats.unknown, color: "bg-slate-500" },
  ];
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/5">
      {segments.map((segment) => (
        <div
          key={segment.key}
          className={segment.color}
          style={{ width: `${(segment.value / total) * 100}%` }}
          title={`${segment.key}: ${segment.value}`}
        />
      ))}
    </div>
  );
}

export function Metric({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: string }) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
      <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">{label}</p>
      <p className={`mt-1 text-lg font-semibold ${tone ?? "text-white"}`}>{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p> : null}
    </div>
  );
}
