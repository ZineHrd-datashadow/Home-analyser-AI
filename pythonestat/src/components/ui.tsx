"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useStore } from "@/lib/store";

/** Small data-fetching hook shared by every workspace (loading / error / reload). */
export function useFetch<T>(loader: () => Promise<T>, deps: unknown[] = [], enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const { notify } = useStore();

  const run = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError(null);
    try {
      const result = await loaderRef.current();
      setData(result);
    } catch (err) {
      const message = (err as Error).message;
      setError(message);
      notify(message, "error");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, notify, ...deps]);

  useEffect(() => {
    void run();
  }, [run]);

  return { data, loading, error, reload: run, setData };
}

/**
 * Depth modes:
 *  - default      resting layered shadow on the glass plane
 *  - interactive  lifts toward the viewer on hover
 *  - floating     raised panel with a deep layered shadow (--float-z controls height)
 *  - tilt         pointer-driven perspective rotation with a light-following shadow
 */
export function GlassCard({
  children,
  className = "",
  strong = false,
  tilt = false,
  sunken = false,
  floating = false,
  interactive = false,
}: {
  children: ReactNode;
  className?: string;
  strong?: boolean;
  tilt?: boolean;
  sunken?: boolean;
  floating?: boolean;
  interactive?: boolean;
}) {
  const base = sunken ? "glass-sunken" : strong ? "glass-strong" : "glass";
  const depth = sunken
    ? ""
    : tilt
      ? "depth-card tilt-3d"
      : floating
        ? "depth-float"
        : interactive
          ? "depth-card is-interactive"
          : "depth-card";

  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (!tilt || document.documentElement.dataset.motion === "reduced") return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / Math.max(r.width, 1) - 0.5;
    const py = (e.clientY - r.top) / Math.max(r.height, 1) - 0.5;
    el.style.setProperty("--ry", (px * 8).toFixed(2));
    el.style.setProperty("--rx", (-py * 6).toFixed(2));
    // Glossy highlight follows the pointer (consumed by .tilt-3d::before)
    el.style.setProperty("--gx", `${((px + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty("--gy", `${((py + 0.5) * 100).toFixed(1)}%`);
  };
  const onLeave = (e: PointerEvent<HTMLElement>) => {
    if (!tilt) return;
    e.currentTarget.style.setProperty("--rx", "0");
    e.currentTarget.style.setProperty("--ry", "0");
    e.currentTarget.style.removeProperty("--gx");
    e.currentTarget.style.removeProperty("--gy");
  };

  return (
    <section onPointerMove={onMove} onPointerLeave={onLeave} className={`${base} ${depth} rounded-[var(--radius-lg)] ${className}`}>
      {children}
    </section>
  );
}

export function PanelHeader({
  eyebrow,
  title,
  subtitle,
  right,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow mb-1">{eyebrow}</p> : null}
        <h2 className="font-display truncate text-[1.05rem] font-semibold text-[var(--text)]">{title}</h2>
        {subtitle ? <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{subtitle}</p> : null}
      </div>
      {right ? <div className="flex shrink-0 items-center gap-2">{right}</div> : null}
    </header>
  );
}

export function NeuButton({
  children,
  onClick,
  tone = "neutral",
  size = "md",
  disabled,
  active,
  title,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: "neutral" | "accent" | "copper" | "ghost";
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  active?: boolean;
  title?: string;
  type?: "button" | "submit";
}) {
  const sizes = { sm: "h-8 px-3 text-small", md: "h-9 px-4 text-body", lg: "h-10 px-5 text-ui" };
  const tones = {
    neutral: "",
    accent: "neu-accent",
    copper: "neu-copper",
    ghost: "!shadow-none !bg-transparent border-[var(--border)] hover:!bg-[var(--surface)]",
  };
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      data-pressed={active ? "true" : undefined}
      className={`neu-btn ${sizes[size]} ${tones[tone]} inline-flex items-center justify-center gap-2 whitespace-nowrap`}
    >
      {children}
    </button>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = "default",
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "accent" | "copper" | "danger" | "success";
  icon?: ReactNode;
}) {
  const tones = {
    default: "text-[var(--text)]",
    accent: "text-[var(--accent)]",
    copper: "text-[var(--copper)]",
    danger: "text-[var(--danger)]",
    success: "text-[var(--success)]",
  };
  return (
    <div className="glass depth-card is-interactive rounded-[var(--radius)] px-4 py-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="eyebrow truncate">{label}</p>
        {icon ? <span className="text-[var(--text-dim)]">{icon}</span> : null}
      </div>
      <p className={`stat-value mt-2 ${tones[tone]}`}>{value}</p>
      {hint ? <p className="mt-1.5 text-small leading-snug text-[var(--text-dim)]">{hint}</p> : null}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" | "warning" | "danger" | "success" }) {
  const tones: Record<string, string> = {
    neutral: "text-[var(--text-muted)]",
    accent: "text-[var(--accent)] border-[color-mix(in_srgb,var(--accent)_35%,transparent)]",
    warning: "text-[var(--warning)] border-[color-mix(in_srgb,var(--warning)_35%,transparent)]",
    danger: "text-[var(--danger)] border-[color-mix(in_srgb,var(--danger)_35%,transparent)]",
    success: "text-[var(--success)] border-[color-mix(in_srgb,var(--success)_35%,transparent)]",
  };
  return <span className={`badge ${tones[tone]}`}>{children}</span>;
}

export function SeverityBadge({ severity }: { severity: string }) {
  const tone = severity === "critical" ? "danger" : severity === "high" ? "warning" : severity === "medium" ? "warning" : severity === "low" ? "accent" : "neutral";
  return <Badge tone={tone as "danger"}>{severity}</Badge>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="eyebrow mb-1.5 block">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-small leading-snug text-[var(--text-dim)]">{hint}</span> : null}
    </label>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2.5"
      aria-pressed={checked}
      aria-label={label ?? "toggle"}
    >
      <span
        className="neu-inset relative h-[22px] w-[42px] shrink-0 rounded-full transition-colors"
        style={{ background: checked ? "color-mix(in srgb, var(--accent) 32%, var(--surface-sunken))" : undefined }}
      >
        <span
          className="absolute top-[3px] h-[16px] w-[16px] rounded-full transition-all duration-200"
          style={{
            left: checked ? 23 : 3,
            background: checked ? "linear-gradient(145deg, var(--turquoise), var(--teal-deep))" : "var(--text-dim)",
            boxShadow: "0 2px 6px rgba(0,0,0,0.45)",
          }}
        />
      </span>
      {label ? <span className="text-body text-[var(--text-muted)]">{label}</span> : null}
    </button>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  unit,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  unit?: string;
  format?: (v: number) => string;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="eyebrow">{label}</span>
        <span className="mono text-body text-[var(--accent)]">
          {format ? format(value) : value.toLocaleString()}
          {unit ? ` ${unit}` : ""}
        </span>
      </div>
      <input className="neu-slider" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-[var(--text-muted)]">
      <span className="relative inline-flex h-5 w-5">
        <span className="absolute inset-0 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />
      </span>
      <span className="text-xs">{label ?? "Working…"}</span>
    </div>
  );
}

export function Loading({ label = "Computing from the real dataset…" }: { label?: string }) {
  return (
    <div className="glass flex flex-col items-center justify-center gap-4 rounded-[var(--radius-lg)] px-6 py-14 text-center">
      <Spinner label={label} />
      <div className="shimmer h-1 w-56 rounded-full" />
    </div>
  );
}

export function EmptyState({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return (
    <div className="glass-sunken flex flex-col items-center justify-center gap-3 rounded-[var(--radius-lg)] px-6 py-12 text-center">
      <p className="font-display text-base font-semibold text-[var(--text)]">{title}</p>
      <p className="max-w-md text-xs leading-relaxed text-[var(--text-muted)]">{message}</p>
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="glass-sunken rounded-[var(--radius)] border-l-2 border-l-[var(--danger)] px-4 py-3">
      <p className="text-xs leading-relaxed text-[var(--text-muted)]">
        <span className="font-semibold text-[var(--danger)]">Error: </span>
        {message}
      </p>
      {onRetry ? (
        <div className="mt-2">
          <NeuButton size="sm" onClick={onRetry}>
            Retry
          </NeuButton>
        </div>
      ) : null}
    </div>
  );
}

export function ProgressBar({ value, tone = "accent" }: { value: number; tone?: "accent" | "copper" | "danger" }) {
  const colors = { accent: "var(--accent)", copper: "var(--copper)", danger: "var(--danger)" };
  return (
    <div className="neu-inset h-2 w-full overflow-hidden rounded-full">
      <div
        className="h-full rounded-full transition-all duration-500"
        style={{ width: `${Math.max(0, Math.min(100, value * 100))}%`, background: `linear-gradient(90deg, ${colors[tone]}, color-mix(in srgb, ${colors[tone]} 45%, transparent))` }}
      />
    </div>
  );
}

export function DataTable({
  columns,
  rows,
  onRowClick,
  emptyMessage = "No rows",
  maxHeight = 420,
}: {
  columns: { key: string; label: string; align?: "left" | "right"; render?: (row: Record<string, unknown>) => ReactNode }[];
  rows: Record<string, unknown>[];
  onRowClick?: (row: Record<string, unknown>) => void;
  emptyMessage?: string;
  maxHeight?: number;
}) {
  if (!rows.length) return <p className="px-4 py-8 text-center text-xs text-[var(--text-dim)]">{emptyMessage}</p>;
  return (
    <div className="scroll-thin overflow-auto" style={{ maxHeight }}>
      <table className="w-full border-collapse text-left text-body">
        <thead className="sticky top-0 z-10 bg-[var(--surface-strong)] backdrop-blur">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={`border-b border-[var(--border)] px-3 py-2 font-semibold text-[var(--text-dim)] ${c.align === "right" ? "text-right" : ""}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={i}
              onClick={() => onRowClick?.(row)}
              className={`${onRowClick ? "cursor-pointer" : ""} border-b border-[var(--border)] transition-colors hover:bg-[var(--surface)]`}
            >
              {columns.map((c) => (
                <td key={c.key} className={`px-3 py-1.5 text-[var(--text-muted)] ${c.align === "right" ? "text-right mono" : ""}`}>
                  {c.render ? c.render(row) : String(row[c.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function KeyValue({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-2">
      {items.map((it) => (
        <div key={it.label} className="flex items-baseline justify-between gap-3 border-b border-[var(--border)] pb-1.5">
          <dt className="eyebrow">{it.label}</dt>
          <dd className="mono text-right text-body text-[var(--text)]">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="font-display text-sm font-semibold tracking-wide text-[var(--text)]">{children}</h3>
      {right}
    </div>
  );
}

export function DisclosureNote({ children }: { children: ReactNode }) {
  return (
    <div className="glass-sunken rounded-[var(--radius)] border-l-2 border-l-[var(--copper)] px-3.5 py-2.5 text-small leading-relaxed text-[var(--text-muted)]">
      {children}
    </div>
  );
}
