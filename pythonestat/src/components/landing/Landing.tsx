"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ArrowRight, ArrowUpRight, Menu, Moon, Plus, Sun, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { WORKSPACES, WORKSPACE_GROUPS, api, fmtNum, fmtUSD, type WorkspaceGroupId, type WorkspaceId } from "@/lib/api";
import { GlassCard, Stat } from "@/components/ui";
import { LogoMark, WorkspaceIcon } from "@/components/icons";

export interface LandingBenchmark {
  algorithm: string;
  label: string;
  family: string;
  rmsle: number;
  cvStd: number | null;
  folds: number;
  measuredOn: string;
}

export interface LandingStats {
  trainRows: number;
  testRows: number;
  explanatoryVariables: number;
  neighborhoods: number;
  missingPct: number;
  medianPrice: number;
  p25: number;
  p75: number;
  minPrice: number;
  maxPrice: number;
  priceBins: number[];
  model: { label: string; rmsle: number; r2: number; folds: number } | null;
  benchmarks: LandingBenchmark[];
}

/** Typed helper for CSS custom properties consumed by the depth system. */
const vars = (values: Record<string, string | number>) => values as unknown as CSSProperties;
const workspaceHref = (id: WorkspaceId) => `/app?workspace=${id}`;
const workspaceMeta = (id: WorkspaceId) => WORKSPACES.find((w) => w.id === id);

/** Workspace index columns, balanced by item count (4 · 4 · 4 · 2). */
const INDEX_COLUMNS: WorkspaceGroupId[][] = [["overview", "explore"], ["property", "data"], ["modeling"], ["platform"]];

const NAV = [
  { href: "#platform", label: "Platform" },
  { href: "#how", label: "How it works" },
  { href: "#results", label: "Results" },
  { href: "#workspaces", label: "Workspaces" },
  { href: "#faq", label: "FAQ" },
];

const CAPABILITIES: { id: WorkspaceId; title: string; body: string; points: string[] }[] = [
  {
    id: "earth",
    title: "3D Earth Explorer",
    body: "A rotatable, atmospheric globe with day and night shading, verified city search and Ames, Iowa as its reference point.",
    points: ["Smooth camera transitions and quality presets", "Verified gazetteer plus your own GeoJSON layers", "Neighbourhood statistics without invented boundaries"],
  },
  {
    id: "house",
    title: "3D House Studio",
    body: "Procedural architecture generated from real feature values. Storeys, roof, garage, porches, pool and fence respond live.",
    points: ["Front, side, roof, bird's-eye and isometric views", "Click any component to reveal its linked feature", "Side-by-side comparison of two properties"],
  },
  {
    id: "valuation",
    title: "Valuation & What-If",
    body: "Estimate a sale price with a calibrated interval, the features that drove it and the historical sales most like it.",
    points: ["Empirical interval with measured coverage", "What-If simulator with per-feature deltas", "Downloadable valuation report"],
  },
  {
    id: "lab",
    title: "Model Laboratory",
    body: "Twelve models, from a mean baseline to stacked ensembles, compared under identical cross-validation.",
    points: ["RMSLE as the primary Kaggle metric", "Hyperparameter search with median pruning", "Blended and stacked ensembles"],
  },
  {
    id: "diagnostics",
    title: "AI Diagnostics",
    body: "Rule-based and statistical checks on data and models. Each finding carries evidence, severity and a suggested correction.",
    points: ["Leakage, drift, duplicates and overfitting checks", "Isolation Forest, LOF and residual anomaly detection", "Approved, logged, non-destructive repairs"],
  },
  {
    id: "xai",
    title: "Explainable AI",
    body: "Understand every estimate. Linear models get exact attributions; ensembles get additive ablation explanations.",
    points: ["Positive and negative contributions per property", "Global importance from the stored model", "Comparable sales as a qualitative sanity check"],
  },
];

const STEPS = [
  { t: "Import", b: "Load the Kaggle train.csv and test.csv. Schemas are validated and the original files are never modified." },
  { t: "Diagnose", b: "Missingness, duplicates, outliers, leakage and train/test drift are checked before a single model is fitted." },
  { t: "Model", b: "Preprocessing is fitted inside every validation fold. Log-price RMSLE is the headline metric." },
  { t: "Explain & submit", b: "Each estimate ships with an interval, its drivers and comparable sales. Export a validated submission.csv." },
];

const LAYERS = [
  { label: "Workspace shell", note: "Navigation, panels and theme", z: 210, tone: "var(--copper)" },
  { label: "Explanation & 3D", note: "Attributions, globe and house studio", z: 140, tone: "var(--accent)" },
  { label: "Models & diagnostics", note: "Cross-validation, tuning, anomaly rules", z: 70, tone: "var(--info)" },
  { label: "Data & cloud", note: "Records, ownership-scoped storage, sync", z: 0, tone: "var(--success)" },
];

const PROVENANCE = [
  { tag: "Verified", title: "Verified geography", b: "The Ames city centre and a 40-city gazetteer use public coordinates. GeoJSON you import is drawn as verified geometry with its provenance recorded.", tone: "var(--success)" },
  { tag: "Statistical", title: "Neighbourhood statistics", b: "Counts, medians, quality mixes and price bands are aggregated directly from the historical records.", tone: "var(--info)" },
  { tag: "Generated", title: "3D representations", b: "Procedural houses are approximate visualizations derived from features. They are never presented as a reconstruction of a real property.", tone: "var(--copper)" },
  { tag: "Illustrative", title: "Placement markers", b: "The dataset has no coordinates, so neighbourhood markers sit around the city centre for comparison only and are labelled as illustrative.", tone: "var(--warning)" },
];

const SECURITY = [
  { t: "Hashed credentials", b: "Passwords are stored with scrypt and per-user salts. Sessions use random tokens, hashed at rest and kept in httpOnly cookies." },
  { t: "Ownership by design", b: "Every user-owned record is scoped to its owner in the Python API. Database credentials stay on the server and never reach the browser." },
  { t: "Private storage", b: "Datasets and trained model artifacts are stored in PostgreSQL and accessed only through authenticated, owner-scoped API requests." },
  { t: "Local-first sync", b: "The local workspace needs no account. Synchronization reports conflicts and never overwrites newer data." },
];

const FAQ = [
  {
    q: "Is this live market data?",
    a: "No. Every figure comes from the Kaggle Ames Housing study: residential sales in Ames, Iowa between 2006 and 2010. ESTATIQ AI does not show current prices, listings or appraisals.",
  },
  {
    q: "How are prices estimated and checked?",
    a: "Models predict the logarithm of the sale price and are scored with RMSLE, the Kaggle metric, under k-fold cross-validation. Imputation, scaling and encoding are fitted inside each fold, so validation data never leaks into training. Each estimate carries an interval taken from out-of-fold residuals, with its measured coverage shown beside it.",
  },
  {
    q: "Where do the map locations come from?",
    a: "The dataset contains no coordinates or boundaries. The Ames city centre and the city gazetteer use public coordinates. Neighbourhood markers are placed around the city centre for comparison only and are labelled as illustrative. You can import GeoJSON to show verified boundaries.",
  },
  {
    q: "Are the 3D houses real buildings?",
    a: "No. They are approximate visualizations generated from a property's features, such as living area, storeys, roof style and garage size. They are never presented as a reconstruction of a real property.",
  },
  {
    q: "Do I need an account?",
    a: "No. Prediction, diagnostics, the 3D studios and exports all run in the local workspace without signing in. An account adds projects and synchronization, which reports conflicts instead of overwriting newer data.",
  },
  {
    q: "Does it submit to Kaggle for me?",
    a: "No. Kaggle Studio generates and validates submission.csv, then you download it and upload it yourself. The platform never asks for Kaggle credentials.",
  },
];

export function Landing({ stats }: { stats: LandingStats }) {
  const { theme, setTheme } = useStore();

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    api.post("cloud/settings", { theme: next, preferences: {} }).catch(() => undefined);
  };

  return (
    <div id="top" className="relative min-h-screen overflow-x-hidden">
      <div className="app-backdrop" />
      <div className="relative z-10">
        <SiteHeader theme={theme} onToggleTheme={toggleTheme} />
        <main>
          <Hero stats={stats} />
          <DataStrip stats={stats} />
          <Capabilities />
          <HowItWorks />
          <Benchmarks stats={stats} />
          <LayerShowcase />
          <WorkspaceIndex />
          <Provenance />
          <Security />
          <Questions />
          <CallToAction />
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}

function SiteHeader({ theme, onToggleTheme }: { theme: string; onToggleTheme: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 pt-3">
      <div className="container-page">
        <div className="glass-strong depth-top relative flex h-14 items-center justify-between gap-4 rounded-2xl px-3 sm:px-4">
          <Link href="/" className="flex items-center gap-2.5" aria-label="ESTATIQ AI home">
            <span className="brand-mark">
              <LogoMark />
            </span>
            <span className="font-display text-[1rem] font-semibold tracking-tight text-[var(--text)]">ESTATIQ AI</span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Sections">
            {NAV.map((l) => (
              <a key={l.href} href={l.href} className="rounded-lg px-3 py-1.5 text-body text-[var(--text-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]">
                {l.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button type="button" onClick={onToggleTheme} className="neu-btn icon-btn" aria-label="Switch theme" title="Switch theme">
              {theme === "dark" ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <Link href={workspaceHref("cloud")} className="hidden h-[34px] items-center rounded-xl px-3 text-body text-[var(--text-muted)] transition-colors hover:text-[var(--text)] sm:inline-flex">
              Sign in
            </Link>
            <Link href="/app" className="neu-btn neu-accent hidden h-[34px] items-center gap-1.5 px-3.5 text-body sm:inline-flex">
              Launch workspace <ArrowRight size={14} />
            </Link>
            <button type="button" className="neu-btn icon-btn show-lt-lg" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="Menu">
              {open ? <X size={16} /> : <Menu size={16} />}
            </button>
          </div>

          {open ? (
            <div className="glass-strong popover-solid depth-pop show-lt-lg absolute inset-x-0 top-full mt-2 grid gap-1 rounded-2xl p-3">
              {NAV.map((l) => (
                <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 text-ui text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]">
                  {l.label}
                </a>
              ))}
              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-3">
                <Link href={workspaceHref("cloud")} className="neu-btn inline-flex h-10 items-center justify-center text-ui">
                  Sign in
                </Link>
                <Link href="/app" className="neu-btn neu-accent inline-flex h-10 items-center justify-center text-ui">
                  Launch workspace
                </Link>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}

/** Floating-panel composition whose layers respond to the pointer with parallax. */
function HeroStage({ stats }: { stats: LandingStats }) {
  const { reducedMotion } = useStore();
  const ref = useRef<HTMLDivElement>(null);
  const max = Math.max(...stats.priceBins, 1);
  const range = Math.max(stats.maxPrice - stats.minPrice, 1);
  const pct = (v: number) => `${Math.max(0, Math.min(100, ((v - stats.minPrice) / range) * 100))}%`;
  const iqrWidth = `${Math.max(2, ((stats.p75 - stats.p25) / range) * 100)}%`;

  const track = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || reducedMotion) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", (((e.clientX - r.left) / Math.max(r.width, 1)) * 2 - 1).toFixed(3));
    el.style.setProperty("--my", (((e.clientY - r.top) / Math.max(r.height, 1)) * 2 - 1).toFixed(3));
  };
  const reset = () => {
    ref.current?.style.setProperty("--mx", "0");
    ref.current?.style.setProperty("--my", "0");
  };

  return (
    <div
      ref={ref}
      onPointerMove={track}
      onPointerLeave={reset}
      className="depth-stage light-beams relative mx-auto h-[440px] w-full max-w-[600px] sm:h-[500px]"
      style={vars({ "--mx": 0, "--my": 0 })}
    >
      {/* floor glow, furthest back */}
      <div
        className="parallax-layer absolute inset-x-[6%] bottom-[4%] h-[46%] rounded-[50%] bg-[radial-gradient(closest-side,rgba(45,212,191,0.32),transparent_70%)]"
        style={vars({ "--z": "-90px", "--px": "8px", "--tilt": 2 })}
      />

      {/* main dashboard panel */}
      <div className="parallax-layer absolute left-0 top-[10%] w-[78%] sm:w-[74%]" style={vars({ "--z": "0px", "--px": "10px", "--tilt": 4 })}>
        <div className="depth-float glass-strong rounded-[var(--radius-lg)] p-4" style={vars({ "--float-z": "6px" })}>
          <div className="flex items-center gap-3">
            <div className="flex flex-none gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: "var(--danger)", opacity: 0.7 }} />
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: "var(--warning)", opacity: 0.7 }} />
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: "var(--success)", opacity: 0.7 }} />
            </div>
            <span className="mono truncate text-caption text-[var(--text-dim)]">Command Center</span>
          </div>
          {/* Two cells on the left: the price-band card floats over the free corner */}
          <div className="mt-4 grid w-[64%] grid-cols-2 gap-2">
            {[
              { l: "Records", v: fmtNum(stats.trainRows) },
              { l: "Median", v: fmtUSD(stats.medianPrice) },
            ].map((k) => (
              <div key={k.l} className="glass-sunken min-w-0 rounded-xl px-2.5 py-2">
                <p className="eyebrow truncate">{k.l}</p>
                <p className="mono mt-1 truncate text-body text-[var(--text)]">{k.v}</p>
              </div>
            ))}
          </div>
          <div className="glass-sunken mt-4 flex h-32 items-end gap-1.5 rounded-xl p-3">
            {stats.priceBins.map((c, i) => (
              <div
                key={i}
                className="flex-1 rounded-t-md"
                style={{
                  height: `${Math.max(4, (c / max) * 100)}%`,
                  background: "linear-gradient(180deg, var(--accent), color-mix(in srgb, var(--accent) 20%, transparent))",
                  boxShadow: "0 6px 12px -6px rgba(45,212,191,0.5)",
                }}
              />
            ))}
          </div>
          <p className="mt-2 text-caption text-[var(--text-dim)]">Sale price distribution · {fmtNum(stats.trainRows)} historical Ames sales</p>
        </div>
      </div>

      {/* price band card, top right, closest to the viewer */}
      <div className="parallax-layer absolute right-0 top-0 w-[46%] sm:w-[44%]" style={vars({ "--z": "120px", "--px": "24px", "--tilt": 6, "--sheen-delay": "-3s" })}>
        <div className="depth-float depth-bob glass-strong rounded-[var(--radius-lg)] p-4" style={vars({ "--float-z": "0px" })}>
          <p className="eyebrow">Price band</p>
          <p className="font-display mt-1 text-[1.5rem] font-semibold leading-tight text-[var(--accent)]">{fmtUSD(stats.medianPrice)}</p>
          <p className="mt-0.5 text-caption leading-snug text-[var(--text-muted)]">
            median sale · IQR {fmtUSD(stats.p25)} – {fmtUSD(stats.p75)}
          </p>
          <div className="neu-inset relative mt-3 h-2 rounded-full">
            <span className="absolute top-0 h-2 rounded-full" style={{ left: pct(stats.p25), width: iqrWidth, background: "linear-gradient(90deg, var(--teal), var(--copper))" }} />
            <span className="absolute -top-[3px] h-[14px] w-[3px] rounded-full bg-[var(--text)]" style={{ left: pct(stats.medianPrice) }} />
          </div>
          <p className="mt-2 text-caption text-[var(--text-dim)]">
            min {fmtUSD(stats.minPrice)} · max {fmtUSD(stats.maxPrice)}
          </p>
        </div>
      </div>

      {/* active model card, bottom left */}
      <div className="parallax-layer absolute bottom-[2%] left-[2%] w-[50%] sm:w-[46%]" style={vars({ "--z": "70px", "--px": "30px", "--tilt": 5, "--sheen-delay": "-6s" })}>
        <div className="depth-float glass-strong rounded-[var(--radius-lg)] p-4" style={vars({ "--float-z": "0px" })}>
          <p className="eyebrow">Active model</p>
          {stats.model ? (
            <>
              <p className="mt-1 truncate text-ui font-semibold text-[var(--text)]">{stats.model.label}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <p className="eyebrow">RMSLE</p>
                  <p className="mono text-lead text-[var(--accent)]">{stats.model.rmsle.toFixed(4)}</p>
                </div>
                <div>
                  <p className="eyebrow">R² (log)</p>
                  <p className="mono text-lead text-[var(--text)]">{stats.model.r2.toFixed(3)}</p>
                </div>
              </div>
              <p className="mt-2 text-caption leading-snug text-[var(--text-dim)]">{stats.model.folds}-fold cross-validation · preprocessing fitted inside each fold</p>
            </>
          ) : (
            <p className="mt-1 text-small leading-relaxed text-[var(--text-muted)]">No model trained yet. Train one in the Model Laboratory to publish its measured RMSLE here.</p>
          )}
        </div>
      </div>

      {/* status chip, front top left */}
      <div className="parallax-layer absolute left-0 top-[-2%] sm:left-[-2%]" style={vars({ "--z": "150px", "--px": "36px", "--tilt": 3, "--sheen-delay": "-8s" })}>
        <div className="depth-float depth-bob glass-strong inline-flex items-center rounded-full px-3.5 py-2 text-small text-[var(--text)]" style={vars({ "--float-z": "0px" })}>
          <span className="pulse-dot mr-2 inline-block h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
          Kaggle · Ames, Iowa
        </div>
      </div>

      {/* decorative globe, front bottom right */}
      <div className="parallax-layer absolute bottom-[8%] right-[4%] h-[104px] w-[104px] sm:h-[128px] sm:w-[128px]" style={vars({ "--z": "190px", "--px": "44px", "--tilt": 8 })}>
        <div
          aria-hidden
          className="depth-bob gloss-orb relative h-full w-full overflow-hidden rounded-full"
          style={{
            background: "radial-gradient(circle at 32% 30%, #c8fbf1 0%, #2dd4bf 16%, #0f5f73 46%, #06192a 82%)",
            boxShadow: "0 30px 60px -12px rgba(2,6,16,0.6), inset -16px -12px 36px rgba(2,6,16,0.55), 0 0 60px rgba(45,212,191,0.35)",
          }}
        >
          <span className="globe-meridians" />
        </div>
      </div>
    </div>
  );
}

function Hero({ stats }: { stats: LandingStats }) {
  return (
    <section className="container-page grid items-center gap-12 pb-14 pt-10 lg:grid-cols-[1.02fr_1fr] lg:pt-16">
      <div className="depth-rise min-w-0">
        <span className="badge">
          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
          Kaggle · Ames, Iowa housing (2006–2010)
        </span>
        <h1 className="font-display mt-6 text-[clamp(2.3rem,4.6vw,3.9rem)] font-semibold leading-[1.03] tracking-[-0.03em] text-[var(--text)]">
          Price homes with <span className="text-[var(--accent)]">evidence</span>. Explain every number. See the property in{" "}
          <span className="text-[var(--copper)]">3D</span>.
        </h1>
        <p className="mt-6 max-w-xl text-[1.02rem] leading-relaxed text-[var(--text-muted)]">
          A real estate intelligence platform built on the Kaggle Ames Housing study. Cross-validated price models, transparent explanations, AI
          diagnostics, neighbourhood geography and a 3D studio that visualizes every feature.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/app" className="neu-btn neu-accent inline-flex h-11 items-center gap-2 px-5 text-ui">
            Launch ESTATIQ AI <ArrowRight size={16} />
          </Link>
          <Link href={workspaceHref("earth")} className="neu-btn inline-flex h-11 items-center px-5 text-ui">
            Explore the 3D Earth
          </Link>
        </div>
        <dl className="mt-10 grid max-w-xl grid-cols-3 gap-3">
          {[
            { k: "Records", v: fmtNum(stats.trainRows) },
            { k: "Metric", v: "RMSLE" },
            { k: "Account", v: "Optional" },
          ].map((c) => (
            <div key={c.k} className="depth-card glass min-w-0 rounded-xl px-3.5 py-3">
              <dt className="eyebrow truncate">{c.k}</dt>
              <dd className="mono mt-1 text-ui text-[var(--text)]">{c.v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 max-w-lg text-small leading-relaxed text-[var(--text-dim)]">
          Historical Ames, Iowa sales only. ESTATIQ AI does not show live market prices, listings or appraisals.
        </p>
      </div>
      <HeroStage stats={stats} />
    </section>
  );
}

function SectionHead({ eyebrow, title, subtitle, align = "center" }: { eyebrow: string; title: string; subtitle?: string; align?: "center" | "left" }) {
  return (
    <div className="section-head" data-align={align}>
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="section-title">{title}</h2>
      {subtitle ? <p className="section-lede">{subtitle}</p> : null}
    </div>
  );
}

function DataStrip({ stats }: { stats: LandingStats }) {
  const items: { label: string; value: string; hint: string; tone?: "accent" | "copper" }[] = [
    { label: "Training sales", value: fmtNum(stats.trainRows), hint: "Id 1–1460 · SalePrice target" },
    { label: "Test homes", value: fmtNum(stats.testRows), hint: "unlabeled · Id 1461–2919" },
    { label: "Explanatory variables", value: fmtNum(stats.explanatoryVariables), hint: "documented Ames columns" },
    { label: "Neighbourhoods", value: fmtNum(stats.neighborhoods), hint: "statistical regions" },
    { label: "Median sale price", value: fmtUSD(stats.medianPrice), hint: `${fmtUSD(stats.minPrice)} – ${fmtUSD(stats.maxPrice)}`, tone: "accent" },
    { label: "Missing cells", value: `${stats.missingPct.toFixed(2)}%`, hint: "handled inside each fold", tone: "copper" },
  ];
  return (
    <section id="data" className="section">
      <div className="container-page">
        <GlassCard floating className="p-6 sm:p-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
            <div>
              <p className="eyebrow">The dataset</p>
              <h2 className="font-display mt-2 text-[1.5rem] font-semibold leading-tight text-[var(--text)]">Built on verified historical sales</h2>
            </div>
            <p className="max-w-md text-body leading-relaxed text-[var(--text-muted)]">
              Kaggle · House Prices: Advanced Regression Techniques, Dean De Cock&apos;s Ames, Iowa study of 2006–2010 sales. Every figure on this page
              is computed from the records.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {items.map((i) => (
              <Stat key={i.label} label={i.label} value={i.value} hint={i.hint} tone={i.tone} />
            ))}
          </div>
        </GlassCard>
      </div>
    </section>
  );
}

function Capabilities() {
  return (
    <section id="platform" className="section">
      <div className="container-page">
        <SectionHead
          eyebrow="Platform"
          title="Every workspace, one spatial identity"
          subtitle="Six analytical environments share one depth language: floating panels, perspective, layered shadows and glossy highlights that follow your pointer."
        />
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {CAPABILITIES.map((c, i) => {
            const meta = workspaceMeta(c.id);
            return (
              <GlassCard key={c.id} tilt className="flex flex-col gap-4 p-6">
                <div className="flex items-center justify-between">
                  <span
                    className="grid h-11 w-11 place-items-center rounded-2xl text-[var(--accent)]"
                    style={{ background: "var(--surface-sunken)", boxShadow: "inset 3px 3px 7px var(--neu-dark), inset -3px -3px 7px var(--neu-light)" }}
                  >
                    <WorkspaceIcon id={c.id} size={20} />
                  </span>
                  <span className="mono text-caption text-[var(--text-dim)]">0{i + 1}</span>
                </div>
                <h3 className="font-display text-[1.1rem] font-semibold text-[var(--text)]">{c.title}</h3>
                <p className="text-ui leading-relaxed text-[var(--text-muted)]">{c.body}</p>
                <ul className="grid gap-2">
                  {c.points.map((p) => (
                    <li key={p} className="flex gap-2.5 text-body leading-snug text-[var(--text-muted)]">
                      <span className="mt-[7px] h-1 w-1 flex-none rounded-full bg-[var(--accent)]" />
                      {p}
                    </li>
                  ))}
                </ul>
                <Link href={workspaceHref(c.id)} className="mt-auto inline-flex items-center gap-1.5 pt-2 text-body font-medium text-[var(--accent)] hover:underline">
                  Open {meta?.label ?? c.title} <ArrowRight size={14} />
                </Link>
              </GlassCard>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section id="how" className="section">
      <div className="container-page">
        <SectionHead eyebrow="How it works" title="From a CSV to an explained price" subtitle="Four stages, each one verifiable. Nothing is skipped and nothing is hidden behind a single score." />
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map((s, i) => (
            <div key={s.t} style={vars({ "--sheen-delay": `${i * -2.4}s` })}>
              <GlassCard floating className="flex h-full flex-col gap-4 p-6">
                <span className="font-display text-[2.4rem] font-semibold leading-none text-[var(--accent)] opacity-80">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="font-display text-[1.05rem] font-semibold text-[var(--text)]">{s.t}</h3>
                <p className="text-ui leading-relaxed text-[var(--text-muted)]">{s.b}</p>
              </GlassCard>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Cross-validated scores recorded in this workspace. Rendered only from real experiment rows. */
function Benchmarks({ stats }: { stats: LandingStats }) {
  const rows = stats.benchmarks;
  const worst = Math.max(...rows.map((r) => r.rmsle), 0.0001);
  const best = rows[0];
  const baseline = rows.find((r) => r.algorithm === "mean");
  const gain = best && baseline && baseline.rmsle > 0 && best.algorithm !== "mean" ? (1 - best.rmsle / baseline.rmsle) * 100 : null;

  return (
    <section id="results" className="section">
      <div className="container-page">
        <SectionHead
          eyebrow="Results"
          title="Measured, not claimed"
          subtitle="Scores recorded in this workspace by k-fold cross-validation, with preprocessing fitted inside each fold. Lower RMSLE is better."
        />
        <GlassCard floating className="overflow-hidden">
          {best ? (
            <>
              <div className="flex flex-wrap items-center gap-x-12 gap-y-4 border-b border-[var(--border)] px-5 py-5 sm:px-6">
                <div>
                  <p className="eyebrow">Best recorded</p>
                  <p className="mt-1 text-lead text-[var(--text)]">
                    <span className="font-semibold">{best.label}</span> <span className="mono text-[var(--accent)]">RMSLE {best.rmsle.toFixed(4)}</span>
                  </p>
                </div>
                {gain !== null ? (
                  <div>
                    <p className="eyebrow">Against the mean baseline</p>
                    <p className="mono mt-1 text-lead text-[var(--text)]">{gain.toFixed(1)}% lower error</p>
                  </div>
                ) : null}
                <div>
                  <p className="eyebrow">Algorithms compared</p>
                  <p className="mono mt-1 text-lead text-[var(--text)]">{rows.length}</p>
                </div>
              </div>
              <div className="scroll-thin overflow-x-auto">
                <table className="bench-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: "right" }}>#</th>
                      <th>Model</th>
                      <th>Family</th>
                      <th style={{ textAlign: "right" }}>RMSLE</th>
                      <th style={{ textAlign: "right" }}>Fold σ</th>
                      <th style={{ textAlign: "right" }}>Folds</th>
                      <th>Relative error</th>
                      <th style={{ textAlign: "right" }}>Measured</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={r.algorithm}>
                        <td className="num text-[var(--text-dim)]">{i + 1}</td>
                        <td>
                          <span className="font-medium text-[var(--text)]">{r.label}</span>
                          {i === 0 ? (
                            <span className="badge ml-2 text-[var(--accent)]" style={{ borderColor: "color-mix(in srgb, var(--accent) 40%, transparent)" }}>
                              Best
                            </span>
                          ) : null}
                        </td>
                        <td className="capitalize">{r.family}</td>
                        <td className="num" style={{ color: i === 0 ? "var(--accent)" : "var(--text)" }}>
                          {r.rmsle.toFixed(4)}
                        </td>
                        <td className="num">{r.cvStd !== null ? r.cvStd.toFixed(4) : "—"}</td>
                        <td className="num">{r.folds}</td>
                        <td style={{ width: "22%" }}>
                          <div className="neu-inset h-1.5 min-w-[96px] overflow-hidden rounded-full">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(3, (r.rmsle / worst) * 100)}%`,
                                background: i === 0 ? "linear-gradient(90deg, var(--teal), var(--turquoise))" : "linear-gradient(90deg, var(--copper), var(--copper-soft))",
                              }}
                            />
                          </div>
                        </td>
                        <td className="num text-[var(--text-dim)]">{r.measuredOn}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-[var(--border)] px-5 py-3.5 text-small leading-relaxed text-[var(--text-dim)] sm:px-6">
                The best cross-validated score recorded for each algorithm. Fold σ is the spread across validation folds. Scores change when you
                retrain with different features or settings.
              </p>
            </>
          ) : (
            <div className="px-6 py-14 text-center">
              <p className="font-display text-[1.1rem] font-semibold text-[var(--text)]">No experiments recorded yet</p>
              <p className="mx-auto mt-2 max-w-md text-ui leading-relaxed text-[var(--text-muted)]">
                Run a model comparison and the measured scores appear here. Nothing on this page is a placeholder figure.
              </p>
              <Link href={workspaceHref("lab")} className="neu-btn neu-accent mt-6 inline-flex h-10 items-center gap-2 px-5 text-ui">
                Open the Model Laboratory <ArrowRight size={15} />
              </Link>
            </div>
          )}
        </GlassCard>
      </div>
    </section>
  );
}

/** Four stacked plates in true 3D: preserve-3d with translateZ per layer (no backdrop-filter inside). */
function LayerShowcase() {
  return (
    <section className="section">
      <div className="container-page grid items-center gap-12 lg:grid-cols-2">
        <div>
          <SectionHead
            align="left"
            eyebrow="Spatial architecture"
            title="Depth that carries meaning"
            subtitle="Each layer of the platform sits at its own height. Upper layers are closer to you and carry the decisions; lower layers hold the data."
          />
          <ul className="grid gap-3">
            {LAYERS.map((l, i) => (
              <li key={l.label} className="depth-card glass-sunken flex items-center gap-4 rounded-xl px-4 py-3">
                <span className="mono text-small" style={{ color: l.tone }}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0">
                  <p className="text-ui font-semibold text-[var(--text)]">{l.label}</p>
                  <p className="text-small text-[var(--text-dim)]">{l.note}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="depth-stage relative h-[340px] w-full sm:h-[400px]">
          <div className="absolute inset-0" style={{ transformStyle: "preserve-3d", transform: "rotateX(58deg) rotateZ(-24deg)" }}>
            {LAYERS.map((l) => (
              <div
                key={l.label}
                className="gloss-plate rounded-[22px] border border-[var(--border-strong)]"
                style={{
                  position: "absolute",
                  inset: "12% 8%",
                  transform: `translate3d(0, 0, ${l.z}px)`,
                  boxShadow: "var(--shadow-layer-2)",
                  borderTop: `2px solid ${l.tone}`,
                  backgroundImage: `linear-gradient(145deg, color-mix(in srgb, var(--surface-strong) 88%, transparent), color-mix(in srgb, var(--surface) 62%, transparent)), repeating-linear-gradient(90deg, transparent 0 38px, color-mix(in srgb, ${l.tone} 14%, transparent) 38px 39px)`,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function WorkspaceIndex() {
  return (
    <section id="workspaces" className="section">
      <div className="container-page">
        <SectionHead
          eyebrow="Workspaces"
          title={`${WORKSPACES.length} workspaces, organised by task`}
          subtitle="Each one opens directly. A selected neighbourhood or property carries across them."
        />
        <GlassCard floating className="p-4 sm:p-7">
          <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {INDEX_COLUMNS.map((groupIds, col) => (
              <div key={col} className="grid content-start gap-7">
                {groupIds.map((groupId) => (
                  <div key={groupId}>
                    <p className="eyebrow px-2.5">{WORKSPACE_GROUPS.find((g) => g.id === groupId)?.label}</p>
                    <ul className="mt-2 grid gap-0.5">
                      {WORKSPACES.filter((w) => w.group === groupId).map((w) => (
                        <li key={w.id}>
                          <Link href={workspaceHref(w.id)} className="index-link">
                            <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-[var(--surface-sunken)] text-[var(--accent)]">
                              <WorkspaceIcon id={w.id} size={17} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-ui font-medium text-[var(--text)]">{w.label}</span>
                              <span className="block truncate text-small text-[var(--text-dim)]">{w.hint}</span>
                            </span>
                            <ArrowUpRight size={15} className="text-[var(--text-dim)]" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                {col === INDEX_COLUMNS.length - 1 ? (
                  <Link href="/app" className="glass-sunken depth-card is-interactive mx-2.5 flex items-center justify-between gap-3 rounded-xl px-4 py-3.5">
                    <span className="min-w-0">
                      <span className="block text-ui font-semibold text-[var(--text)]">Open the workspace</span>
                      <span className="block text-small text-[var(--text-dim)]">Starts in the Command Center</span>
                    </span>
                    <ArrowRight size={16} className="flex-none text-[var(--accent)]" />
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        </GlassCard>
      </div>
    </section>
  );
}

function Provenance() {
  return (
    <section className="section">
      <div className="container-page">
        <SectionHead
          eyebrow="Geographic honesty"
          title="Four kinds of geography, never confused"
          subtitle="ESTATIQ AI separates what is measured from what is generated. Every view tells you which one you are looking at."
        />
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {PROVENANCE.map((p) => (
            <GlassCard key={p.title} interactive className="flex h-full flex-col gap-3 p-6">
              <span className="badge self-start" style={{ color: p.tone, borderColor: `color-mix(in srgb, ${p.tone} 40%, transparent)` }}>
                {p.tag}
              </span>
              <h3 className="font-display text-[1rem] font-semibold text-[var(--text)]">{p.title}</h3>
              <p className="text-ui leading-relaxed text-[var(--text-muted)]">{p.b}</p>
            </GlassCard>
          ))}
        </div>
      </div>
    </section>
  );
}

function Security() {
  return (
    <section id="security" className="section">
      <div className="container-page grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <SectionHead
            align="left"
            eyebrow="Security & cloud"
            title="Secure by construction, local-first"
            subtitle="Cloud features are optional. Prediction, diagnostics, 3D and export all work in the local workspace without an account."
          />
          <p className="text-ui leading-relaxed text-[var(--text-dim)]">
            The browser communicates with the Python API. PostgreSQL credentials and all privileged database operations remain on the server.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {SECURITY.map((s) => (
            <GlassCard key={s.t} interactive className="p-5">
              <h3 className="font-display text-[1rem] font-semibold text-[var(--text)]">{s.t}</h3>
              <p className="mt-2 text-ui leading-relaxed text-[var(--text-muted)]">{s.b}</p>
            </GlassCard>
          ))}
        </div>
      </div>
    </section>
  );
}

function Questions() {
  return (
    <section id="faq" className="section">
      <div className="container-page grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <SectionHead align="left" eyebrow="Questions" title="What people ask first" subtitle="Short answers about the data, the models and what the platform does not do." />
          <Link href="/app" className="inline-flex items-center gap-1.5 text-ui font-medium text-[var(--accent)] hover:underline">
            See it in the workspace <ArrowRight size={15} />
          </Link>
        </div>
        <div className="grid content-start gap-3">
          {FAQ.map((item, i) => (
            <details key={item.q} className="glass depth-card faq-item rounded-2xl" open={i === 0}>
              <summary>
                {item.q}
                <Plus size={17} aria-hidden />
              </summary>
              <p className="faq-body">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function CallToAction() {
  return (
    <section className="section">
      <div className="container-page">
        <GlassCard strong floating className="relative overflow-hidden px-6 py-14 text-center sm:px-12">
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_70%_at_50%_0%,rgba(45,212,191,0.24),transparent_70%)]" />
          <div aria-hidden className="pointer-events-none absolute -bottom-24 left-1/2 h-64 w-[120%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgba(217,144,95,0.2),transparent)]" />
          <p className="eyebrow relative">Ready when you are</p>
          <h2 className="section-title relative mx-auto max-w-2xl">Open the workspace and explore the Ames data in three dimensions.</h2>
          <div className="relative mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href="/app" className="neu-btn neu-accent inline-flex h-12 items-center gap-2 px-6 text-lead">
              Launch ESTATIQ AI <ArrowRight size={16} />
            </Link>
            <Link href={workspaceHref("house")} className="neu-btn inline-flex h-12 items-center px-6 text-lead">
              Build a 3D house
            </Link>
          </div>
        </GlassCard>
      </div>
    </section>
  );
}

function SiteFooter() {
  const columns: { title: string; ids: WorkspaceId[] }[] = [
    { title: "Explore", ids: ["command", "earth", "neighborhood", "insights"] },
    { title: "Property & data", ids: ["valuation", "house", "data", "diagnostics"] },
    { title: "Modeling", ids: ["lab", "xai", "experiments", "kaggle"] },
    { title: "Platform", ids: ["cloud", "settings"] },
  ];
  return (
    <footer className="mt-10 border-t border-[var(--border)]">
      <div className="container-page grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.5fr_repeat(4,1fr)]">
        <div className="sm:col-span-2 lg:col-span-1">
          <div className="flex items-center gap-2.5">
            <span className="brand-mark">
              <LogoMark />
            </span>
            <span className="font-display text-[1rem] font-semibold text-[var(--text)]">ESTATIQ AI</span>
          </div>
          <p className="mt-4 max-w-sm text-body leading-relaxed text-[var(--text-muted)]">
            Real estate intelligence built on historical Ames, Iowa housing data. Predictions describe 2006–2010 sales. They are not live market
            prices, listings or appraisals.
          </p>
          <p className="mt-3 text-small text-[var(--text-dim)]">
            Data:{" "}
            <a href="https://www.kaggle.com/competitions/house-prices-advanced-regression-techniques/" target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">
              Kaggle · House Prices: Advanced Regression Techniques
            </a>
          </p>
        </div>
        {columns.map((col) => (
          <div key={col.title}>
            <p className="eyebrow">{col.title}</p>
            <ul className="mt-4 grid gap-2.5">
              {col.ids.map((id) => (
                <li key={id}>
                  <Link href={workspaceHref(id)} className="text-body text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]">
                    {workspaceMeta(id)?.label ?? id}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="section-rule" />
      <div className="container-page flex flex-wrap items-center justify-between gap-3 py-6 text-small text-[var(--text-dim)]">
        <span>© ESTATIQ AI</span>
        <span>Generated 3D architecture is an approximate visualization, not a reconstruction of a real property.</span>
        <a href="#top" className="text-[var(--text-muted)] hover:text-[var(--accent)]">
          Back to top
        </a>
      </div>
    </footer>
  );
}
