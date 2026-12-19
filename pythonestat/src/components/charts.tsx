"use client";

import { useMemo } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { useStore } from "@/lib/store";
import { fmtNum, fmtUSD } from "@/lib/api";

export interface Palette {
  accent: string;
  copper: string;
  text: string;
  muted: string;
  dim: string;
  grid: string;
  surface: string;
  danger: string;
  success: string;
  info: string;
  series: string[];
}

export function usePalette(): Palette {
  const { theme } = useStore();
  return useMemo(() => {
    const dark = theme !== "light";
    return {
      accent: dark ? "#2dd4bf" : "#0f766e",
      copper: dark ? "#d9905f" : "#a9673c",
      text: dark ? "#eef2f7" : "#1d2733",
      muted: dark ? "#9fb0c6" : "#55636f",
      dim: dark ? "#6f8199" : "#7d8b98",
      grid: dark ? "rgba(120,160,200,0.12)" : "rgba(60,80,100,0.12)",
      surface: dark ? "rgba(12,18,30,0.92)" : "rgba(255,255,255,0.94)",
      danger: dark ? "#f87171" : "#dc2626",
      success: dark ? "#34d399" : "#047857",
      info: dark ? "#60a5fa" : "#1d4ed8",
      series: dark
        ? ["#2dd4bf", "#d9905f", "#60a5fa", "#a78bfa", "#f472b6", "#34d399", "#fbbf24"]
        : ["#0f766e", "#a9673c", "#1d4ed8", "#7c3aed", "#be185d", "#047857", "#b45309"],
    };
  }, [theme]);
}

function ChartTooltip({ active, payload, label, formatter }: { active?: boolean; payload?: { name?: string; value?: number | string; color?: string; dataKey?: string }[]; label?: string | number; formatter?: (v: number) => string }) {
  const p = usePalette();
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-strong rounded-xl px-3 py-2 text-small" style={{ background: p.surface }}>
      {label !== undefined ? <p className="mb-1 font-semibold text-[var(--text)]">{label}</p> : null}
      {payload.map((entry, i) => (
        <p key={i} className="flex items-center gap-2 text-[var(--text-muted)]">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: entry.color }} />
          <span className="text-[var(--text-dim)]">{entry.name}</span>
          <span className="mono ml-auto text-[var(--text)]">{typeof entry.value === "number" ? (formatter ? formatter(entry.value) : fmtNum(entry.value, 2)) : entry.value}</span>
        </p>
      ))}
    </div>
  );
}

export function ChartFrame({ children, height = 260 }: { children: React.ReactNode; height?: number }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        {children as React.ReactElement}
      </ResponsiveContainer>
    </div>
  );
}

export function PriceLineChart({ data, xKey, series, height = 260, money = true }: { data: Record<string, unknown>[]; xKey: string; series: { key: string; name: string; color?: string }[]; height?: number; money?: boolean }) {
  const p = usePalette();
  return (
    <ChartFrame height={height}>
      <LineChart data={data} margin={{ top: 8, right: 14, bottom: 4, left: 6 }}>
        <CartesianGrid stroke={p.grid} strokeDasharray="3 5" vertical={false} />
        <XAxis dataKey={xKey} tick={{ fill: p.dim, fontSize: 11 }} axisLine={{ stroke: p.grid }} tickLine={false} />
        <YAxis tick={{ fill: p.dim, fontSize: 11 }} axisLine={false} tickLine={false} width={64} tickFormatter={(v) => (money ? `$${Math.round(v / 1000)}k` : fmtNum(Number(v), 2))} />
        <Tooltip content={<ChartTooltip formatter={money ? (v) => fmtUSD(v) : (v) => fmtNum(v, 4)} />} />
        <Legend wrapperStyle={{ fontSize: 11, color: p.muted }} />
        {series.map((s, i) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color ?? p.series[i % p.series.length]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
        ))}
      </LineChart>
    </ChartFrame>
  );
}

export function GroupedBarChart({ data, xKey, series, height = 260, money = true, horizontal = false }: { data: Record<string, unknown>[]; xKey: string; series: { key: string; name: string; color?: string }[]; height?: number; money?: boolean; horizontal?: boolean }) {
  const p = usePalette();
  const layout = horizontal ? { layout: "vertical" as const } : {};
  return (
    <ChartFrame height={height}>
      <BarChart data={data} margin={{ top: 8, right: 14, bottom: 4, left: horizontal ? 10 : 6 }} {...layout}>
        <CartesianGrid stroke={p.grid} strokeDasharray="3 5" vertical={horizontal} horizontal={!horizontal} />
        {horizontal ? (
          <>
            <XAxis type="number" tick={{ fill: p.dim, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => (money ? `$${Math.round(v / 1000)}k` : fmtNum(Number(v), 2))} />
            <YAxis type="category" dataKey={xKey} tick={{ fill: p.dim, fontSize: 11 }} axisLine={false} tickLine={false} width={92} />
          </>
        ) : (
          <>
            <XAxis dataKey={xKey} tick={{ fill: p.dim, fontSize: 11 }} axisLine={{ stroke: p.grid }} tickLine={false} interval={0} angle={data.length > 10 ? -28 : 0} height={data.length > 10 ? 56 : 30} textAnchor={data.length > 10 ? "end" : "middle"} />
            <YAxis tick={{ fill: p.dim, fontSize: 11 }} axisLine={false} tickLine={false} width={64} tickFormatter={(v) => (money ? `$${Math.round(v / 1000)}k` : fmtNum(Number(v), 2))} />
          </>
        )}
        <Tooltip content={<ChartTooltip formatter={money ? (v) => fmtUSD(v) : (v) => fmtNum(v, 4)} />} cursor={{ fill: "rgba(148,178,214,0.07)" }} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color ?? p.series[i % p.series.length]} radius={[6, 6, 2, 2]} maxBarSize={42} />
        ))}
      </BarChart>
    </ChartFrame>
  );
}

export function HistogramChart({ data, xKey = "bin", yKey = "count", height = 240, color, xFormatter }: { data: Record<string, unknown>[]; xKey?: string; yKey?: string; height?: number; color?: string; xFormatter?: (v: number) => string }) {
  const p = usePalette();
  return (
    <ChartFrame height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 14, bottom: 4, left: 6 }}>
        <defs>
          <linearGradient id={`hist-${yKey}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color ?? p.accent} stopOpacity={0.55} />
            <stop offset="100%" stopColor={color ?? p.accent} stopOpacity={0.04} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={p.grid} strokeDasharray="3 5" vertical={false} />
        <XAxis dataKey={xKey} tick={{ fill: p.dim, fontSize: 10 }} axisLine={{ stroke: p.grid }} tickLine={false} tickFormatter={(v) => (xFormatter ? xFormatter(Number(v)) : fmtNum(Number(v)))} />
        <YAxis tick={{ fill: p.dim, fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
        <Tooltip content={<ChartTooltip />} />
        <Area type="monotone" dataKey={yKey} name="records" stroke={color ?? p.accent} strokeWidth={2} fill={`url(#hist-${yKey})`} />
      </AreaChart>
    </ChartFrame>
  );
}

export function ActualVsPredicted({ data, height = 280 }: { data: { actual: number; predicted: number }[]; height?: number }) {
  const p = usePalette();
  const max = Math.max(...data.map((d) => Math.max(d.actual, d.predicted)), 1);
  return (
    <ChartFrame height={height}>
      <ScatterChart margin={{ top: 10, right: 16, bottom: 8, left: 6 }}>
        <CartesianGrid stroke={p.grid} strokeDasharray="3 5" />
        <XAxis type="number" dataKey="actual" name="Actual" domain={[0, max]} tick={{ fill: p.dim, fontSize: 11 }} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} />
        <YAxis type="number" dataKey="predicted" name="Predicted" domain={[0, max]} tick={{ fill: p.dim, fontSize: 11 }} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} width={56} />
        <ZAxis range={[16, 16]} />
        <Tooltip content={<ChartTooltip formatter={(v) => fmtUSD(v)} />} cursor={{ strokeDasharray: "3 3" }} />
        <ReferenceLine segment={[{ x: 0, y: 0 }, { x: max, y: max }]} stroke={p.copper} strokeDasharray="6 4" />
        <Scatter name="properties" data={data} fill={p.accent} fillOpacity={0.62} />
      </ScatterChart>
    </ChartFrame>
  );
}

export function ContributionBars({ data, height = 320 }: { data: { feature: string; priceImpact: number }[]; height?: number }) {
  const p = usePalette();
  return (
    <ChartFrame height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
        <CartesianGrid stroke={p.grid} strokeDasharray="3 5" horizontal={false} />
        <XAxis type="number" tick={{ fill: p.dim, fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v > 0 ? "+" : ""}$${Math.round(v / 1000)}k`} />
        <YAxis type="category" dataKey="feature" tick={{ fill: p.muted, fontSize: 10.5 }} axisLine={false} tickLine={false} width={128} />
        <Tooltip content={<ChartTooltip formatter={(v) => `${v > 0 ? "+" : ""}${fmtUSD(v)}`} />} cursor={{ fill: "rgba(148,178,214,0.06)" }} />
        <ReferenceLine x={0} stroke={p.grid} />
        <Bar dataKey="priceImpact" name="price impact" radius={[4, 4, 4, 4]} maxBarSize={16}>
          {data.map((d, i) => (
            <Cell key={i} fill={d.priceImpact >= 0 ? p.accent : p.copper} fillOpacity={0.85} />
          ))}
        </Bar>
      </BarChart>
    </ChartFrame>
  );
}

export function RadialGauge({ value, max = 100, label, sublabel, tone = "accent" }: { value: number; max?: number; label: string; sublabel?: string; tone?: "accent" | "copper" | "danger" }) {
  const p = usePalette();
  const pct = Math.max(0, Math.min(1, value / max));
  const color = tone === "danger" ? p.danger : tone === "copper" ? p.copper : p.accent;
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-4">
      <svg width="132" height="132" viewBox="0 0 132 132" className="shrink-0">
        <defs>
          <linearGradient id={`gauge-${tone}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="1" />
            <stop offset="100%" stopColor={color} stopOpacity="0.35" />
          </linearGradient>
        </defs>
        <circle cx="66" cy="66" r={r} fill="none" stroke={p.grid} strokeWidth="11" />
        <circle
          cx="66"
          cy="66"
          r={r}
          fill="none"
          stroke={`url(#gauge-${tone})`}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          transform="rotate(-90 66 66)"
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(0.22,1,0.36,1)" }}
        />
        <text x="66" y="62" textAnchor="middle" className="font-display" style={{ fill: p.text, fontSize: 26, fontWeight: 600 }}>
          {Math.round(value)}
        </text>
        <text x="66" y="82" textAnchor="middle" style={{ fill: p.dim, fontSize: 10, letterSpacing: 1.4 }}>
          {label.toUpperCase()}
        </text>
      </svg>
      {sublabel ? <p className="text-small leading-relaxed text-[var(--text-muted)]">{sublabel}</p> : null}
    </div>
  );
}

export function Sparkline({ values, color, height = 42 }: { values: number[]; color?: string; height?: number }) {
  const p = usePalette();
  if (values.length < 2) return <div style={{ height }} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${height - ((v - min) / range) * (height - 6) - 3}`).join(" ");
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ height, width: "100%" }}>
      <polyline points={pts} fill="none" stroke={color ?? p.accent} strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export function HeatStrip({ values, labels }: { values: number[]; labels: string[] }) {
  const p = usePalette();
  const max = Math.max(...values, 1);
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((v, i) => (
        <div key={i} className="min-w-[62px] flex-1 rounded-lg px-2 py-1.5" style={{ background: `color-mix(in srgb, ${p.accent} ${Math.round((v / max) * 78) + 6}%, var(--surface-sunken))` }}>
          <p className="truncate text-caption text-[var(--text-dim)]">{labels[i]}</p>
          <p className="mono text-body font-semibold text-[var(--text)]">{fmtNum(v)}</p>
        </div>
      ))}
    </div>
  );
}
