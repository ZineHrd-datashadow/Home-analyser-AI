"use client";

/**
 * Application frame.
 *
 *   sidebar │ top bar (breadcrumb · search · status · account)
 *           │ workspace content  (query container for every grid)
 *           │ status bar
 *                                           │ contextual panel
 *
 * Responsive behaviour is driven by CSS (see "LAYOUT SYSTEM" in globals.css):
 * below 1024px the sidebar is a drawer; below 1680px the contextual panel is
 * an overlay instead of a docked column, so it never squeezes the content.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  ChevronsUpDown,
  Cloud,
  CloudOff,
  Database,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Search,
  Sun,
  X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { WORKSPACES, WORKSPACE_GROUPS, api, fmtNum, fmtRmsle, type WorkspaceId } from "@/lib/api";
import { NeuButton } from "./ui";
import { LogoMark, WorkspaceIcon } from "./icons";
import { CommandPalette } from "./command-palette";
import { DatasetGate } from "./dataset-gate";
import { CommandCenter } from "./workspaces/system";
import { EarthExplorer, NeighborhoodExplorer } from "./workspaces/spatial";
import { PropertyValuation, HouseStudio } from "./workspaces/property";
import { ModelLaboratory, ExperimentCenter, KaggleStudio } from "./workspaces/modeling";
import { DataIntelligence, DiagnosticsWorkspace, ExplainableAI, MarketInsights } from "./workspaces/analysis";
import { CloudWorkspace, SettingsWorkspace } from "./workspaces/cloud";

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return matches;
}

/** "⌘" on Apple platforms, "Ctrl" elsewhere. Resolved after mount to keep hydration stable. */
function useModKey(): string {
  const [mod, setMod] = useState("Ctrl");
  useEffect(() => {
    if (/Mac|iPhone|iPad/i.test(navigator.platform ?? "")) setMod("⌘");
  }, []);
  return mod;
}

function Sidebar({ open, onNavigate, onClose }: { open: boolean; onNavigate: (id: WorkspaceId) => void; onClose: () => void }) {
  const { workspace, sidebarCollapsed, setSidebarCollapsed } = useStore();
  return (
    <aside className="glass-strong depth-side app-sidebar" data-collapsed={sidebarCollapsed} data-open={open} aria-label="Workspaces">
      <div className="sidebar-brand">
        <Link href="/" className="flex min-w-0 items-center gap-2.5" title="ESTATIQ AI landing page">
          <span className="brand-mark">
            <LogoMark />
          </span>
          <span className="nav-label min-w-0">
            <span className="font-display block truncate text-[0.95rem] font-semibold leading-tight text-[var(--text)]">ESTATIQ AI</span>
            <span className="block truncate text-[0.625rem] uppercase tracking-[0.16em] text-[var(--text-dim)]">Real Estate Intelligence</span>
          </span>
        </Link>
        <button type="button" className="neu-btn icon-btn show-lt-lg" onClick={onClose} aria-label="Close navigation">
          <X size={16} />
        </button>
      </div>

      <nav className="sidebar-nav scroll-thin">
        {WORKSPACE_GROUPS.map((group) => (
          <div key={group.id} className="nav-section">
            <p className="nav-section-title">{group.label}</p>
            {WORKSPACES.filter((w) => w.group === group.id).map((w) => (
              <button
                key={w.id}
                type="button"
                className="nav-item"
                aria-current={workspace === w.id ? "page" : undefined}
                title={`${w.label}: ${w.hint}`}
                onClick={() => onNavigate(w.id)}
              >
                <WorkspaceIcon id={w.id} size={17} />
                <span className="nav-label truncate">{w.label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-foot">
        <Link href="/" className="neu-btn inline-flex h-[34px] min-w-0 flex-1 items-center justify-center gap-2 px-3 text-small" title="Back to the landing page">
          <ArrowLeft size={14} className="flex-none" />
          <span className="nav-label truncate">Landing page</span>
        </Link>
        <button
          type="button"
          className="neu-btn icon-btn hide-lt-lg"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>
    </aside>
  );
}

function TopBar({
  mod,
  panelVisible,
  onOpenNav,
  onOpenPalette,
  onTogglePanel,
}: {
  mod: string;
  panelVisible: boolean;
  onOpenNav: () => void;
  onOpenPalette: () => void;
  onTogglePanel: () => void;
}) {
  const { workspace, setWorkspace, bootstrap, theme, setTheme, user, notify, refreshBootstrap } = useStore();
  const [findings, setFindings] = useState<{ severity: string }[]>([]);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .get<{ findings: { severity: string }[] }>("data/findings")
      .then((r) => setFindings(r.findings ?? []))
      .catch(() => setFindings([]));
  }, [workspace, bootstrap?.activeModel?.createdAt]);

  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!accountRef.current?.contains(e.target as Node)) setAccountOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [accountOpen]);

  const current = WORKSPACES.find((w) => w.id === workspace) ?? WORKSPACES[0];
  const group = WORKSPACE_GROUPS.find((g) => g.id === current.group);
  const urgent = findings.filter((f) => f.severity === "critical" || f.severity === "high").length;
  const model = bootstrap?.activeModel ?? null;
  const signedIn = Boolean(bootstrap?.signedIn);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    api.post("cloud/settings", { theme: next, preferences: {} }).catch(() => undefined);
  };

  return (
    <header className="glass-strong depth-top app-topbar">
      <button type="button" className="neu-btn icon-btn show-lt-lg" onClick={onOpenNav} aria-label="Open navigation">
        <Menu size={16} />
      </button>

      <nav className="crumbs" aria-label="Breadcrumb">
        <span className="tb-group">{group?.label}</span>
        <ChevronRight size={13} className="tb-group flex-none" aria-hidden />
        <button type="button" className="crumb-current" onClick={onOpenPalette} title={`Switch workspace (${mod} K)`}>
          <WorkspaceIcon id={workspace} size={15} className="flex-none text-[var(--accent)]" />
          <span className="truncate">{current.label}</span>
          <ChevronsUpDown size={13} className="tb-extra flex-none text-[var(--text-dim)]" aria-hidden />
        </button>
      </nav>

      <button type="button" className="search-trigger tb-search" onClick={onOpenPalette} aria-label="Open search and commands">
        <Search size={15} className="flex-none" aria-hidden />
        <span className="min-w-0 flex-1 truncate">Search workspaces, neighbourhoods, records…</span>
        <kbd className="kbd">{mod} K</kbd>
      </button>

      <div className="ml-auto flex flex-none items-center gap-2">
        <span className="status-chip tb-dataset" title={bootstrap?.dataset.origin}>
          <Database size={13} aria-hidden />
          <span className="truncate">{bootstrap?.dataset.name ?? "Loading dataset…"}</span>
        </span>
        <span className="status-chip tb-model" title="Active model">
          <span className="status-dot" data-tone={model ? "ok" : "warn"} />
          <span className="truncate">{model ? `${model.label} · RMSLE ${fmtRmsle(model.rmsle)}` : "No model trained"}</span>
        </span>

        <button type="button" className="neu-btn icon-btn tb-search-icon" onClick={onOpenPalette} aria-label="Search">
          <Search size={16} />
        </button>
        <button
          type="button"
          className="neu-btn icon-btn tb-extra"
          onClick={() => setWorkspace("cloud")}
          title={signedIn ? "Cloud: signed in" : "Local workspace (not signed in)"}
          aria-label="Cloud synchronization status"
        >
          {signedIn ? <Cloud size={16} className="text-[var(--success)]" /> : <CloudOff size={16} />}
        </button>
        <button
          type="button"
          className="neu-btn icon-btn"
          onClick={() => setWorkspace("diagnostics")}
          title={`${findings.length} diagnostic finding${findings.length === 1 ? "" : "s"}`}
          aria-label="Diagnostic findings"
        >
          <Bell size={16} />
          {findings.length ? (
            <span className="count-badge" data-urgent={urgent > 0}>
              {findings.length}
            </span>
          ) : null}
        </button>
        <button type="button" className="neu-btn icon-btn tb-extra" onClick={toggleTheme} title="Switch theme" aria-label="Switch theme">
          {theme === "dark" ? <Moon size={16} /> : <Sun size={16} />}
        </button>
        <button
          type="button"
          className="neu-btn icon-btn"
          onClick={onTogglePanel}
          data-pressed={panelVisible ? "true" : undefined}
          aria-pressed={panelVisible}
          title="Contextual panel"
          aria-label="Toggle contextual panel"
        >
          <PanelRight size={16} />
        </button>

        <div className="relative flex-none" ref={accountRef}>
          <button type="button" className="neu-btn account-btn" onClick={() => setAccountOpen((v) => !v)} aria-haspopup="menu" aria-expanded={accountOpen}>
            <span className="avatar" data-signed={Boolean(user)}>
              {user ? user.displayName.slice(0, 2).toUpperCase() : "LW"}
            </span>
            <span className="tb-account-label max-w-[120px] truncate">{user ? user.displayName : "Local mode"}</span>
          </button>
          {accountOpen ? (
            <div className="glass-strong popover-solid depth-pop absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl p-4" role="menu">
              <p className="eyebrow">Account</p>
              <p className="mt-1 truncate text-ui font-medium text-[var(--text)]">{user ? user.email : "Local workspace"}</p>
              <p className="mt-1.5 text-small leading-relaxed text-[var(--text-muted)]">
                {user
                  ? "Signed in. Projects, models and experiments can synchronize to your cloud workspace."
                  : "Everything runs without an account. Sign in from the Cloud Workspace to synchronize."}
              </p>
              <div className="mt-3 flex gap-2">
                <NeuButton
                  size="sm"
                  tone={user ? "neutral" : "accent"}
                  onClick={() => {
                    setAccountOpen(false);
                    setWorkspace("cloud");
                  }}
                >
                  {user ? "Manage account" : "Sign in"}
                </NeuButton>
                {user ? (
                  <NeuButton
                    size="sm"
                    onClick={async () => {
                      await api.post("auth/logout");
                      setAccountOpen(false);
                      await refreshBootstrap();
                      notify("Signed out. The local workspace is still available.", "info");
                    }}
                  >
                    Sign out
                  </NeuButton>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function ContextPanel({ docked, overlay, onClose }: { docked: boolean; overlay: boolean; onClose: () => void }) {
  const { context } = useStore();
  return (
    <aside className="glass-strong depth-side-right app-panel" data-docked={docked} data-overlay={overlay} aria-label="Contextual intelligence">
      <div className="app-panel-inner scroll-thin">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">Contextual intelligence</p>
            <h2 className="font-display mt-1 text-[1.05rem] font-semibold leading-snug text-[var(--text)]">{context.title}</h2>
          </div>
          <button type="button" className="neu-btn icon-btn" onClick={onClose} aria-label="Close contextual panel">
            <X size={15} />
          </button>
        </div>
        {context.subtitle ? <p className="mt-2 text-small leading-relaxed text-[var(--text-muted)]">{context.subtitle}</p> : null}

        {context.items.length ? (
          <dl className="mt-5 grid gap-2">
            {context.items.map((it, i) => (
              <div key={i} className="glass-sunken rounded-xl px-3 py-2.5">
                <dt className="eyebrow">{it.label}</dt>
                <dd className="mono mt-1 text-ui text-[var(--text)]">{it.value}</dd>
                {it.hint ? <p className="mt-1 text-caption leading-snug text-[var(--text-dim)]">{it.hint}</p> : null}
              </div>
            ))}
          </dl>
        ) : null}

        {context.notes?.length ? (
          <div className="mt-5 grid gap-2">
            {context.notes.map((note, i) => (
              <p key={i} className="glass-sunken rounded-xl border-l-2 border-l-[var(--copper)] px-3 py-2.5 text-small leading-relaxed text-[var(--text-muted)]">
                {note}
              </p>
            ))}
          </div>
        ) : null}

        {context.children ? <div className="mt-5">{context.children}</div> : null}

        {context.actions?.length ? (
          <div className="mt-5 flex flex-wrap gap-2">
            {context.actions.map((a, i) => (
              <NeuButton key={i} size="sm" tone={a.tone === "accent" ? "accent" : "neutral"} onClick={a.onClick}>
                {a.label}
              </NeuButton>
            ))}
          </div>
        ) : null}
      </div>
    </aside>
  );
}

function StatusBar({ mod }: { mod: string }) {
  const { bootstrap, user, webgl, graphics, reducedMotion } = useStore();
  const model = bootstrap?.activeModel ?? null;
  const repairs = bootstrap?.appliedRepairs.length ?? 0;
  return (
    <footer className="app-statusbar" aria-label="Workspace status">
      <span className="sb-item max-w-[60%] shrink-0">
        <span className="status-dot" data-tone={user ? "ok" : "accent"} />
        <span className="truncate">{user ? `Signed in · ${user.email}` : "Local workspace"}</span>
      </span>
      <span className="sb-sep hide-lt-sm" />
      <span className="sb-item hide-lt-sm">
        <Database size={12} aria-hidden />
        {bootstrap ? `${fmtNum(bootstrap.dataset.rows)} train · ${fmtNum(bootstrap.dataset.testRows)} test rows` : "Loading dataset…"}
      </span>
      <span className="sb-sep hide-lt-md" />
      <span className="sb-item hide-lt-md">{model ? `${model.label} · RMSLE ${fmtRmsle(model.rmsle)}` : "No active model"}</span>
      {repairs ? (
        <>
          <span className="sb-sep hide-lt-lg" />
          <span className="sb-item hide-lt-lg">
            {repairs} repair{repairs === 1 ? "" : "s"} applied
          </span>
        </>
      ) : null}
      <span className="flex-1" />
      <span className="sb-item hide-lt-xl">
        {webgl ? "WebGL renderer" : "2D fallback"} · {graphics} graphics{reducedMotion ? " · reduced motion" : ""}
      </span>
      <span className="sb-sep hide-lt-xl" />
      <span className="sb-item">
        <kbd className="kbd">{mod} K</kbd> Search
      </span>
    </footer>
  );
}

function Toasts() {
  const { toasts, dismissToast } = useStore();
  return (
    <div className="pointer-events-none fixed bottom-11 left-1/2 z-[80] flex w-full max-w-lg -translate-x-1/2 flex-col gap-2 px-4" aria-live="polite">
      {toasts.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => dismissToast(t.id)}
          className={`glass-strong depth-pop pointer-events-auto rounded-2xl px-4 py-3 text-left text-body ${
            t.tone === "error" ? "border-l-2 border-l-[var(--danger)]" : t.tone === "success" ? "border-l-2 border-l-[var(--success)]" : "border-l-2 border-l-[var(--accent)]"
          }`}
        >
          <span className="text-[var(--text)]">{t.message}</span>
        </button>
      ))}
    </div>
  );
}

function renderWorkspace(id: WorkspaceId): ReactNode {
  switch (id) {
    case "command":
      return <CommandCenter />;
    case "earth":
      return <EarthExplorer />;
    case "valuation":
      return <PropertyValuation />;
    case "house":
      return <HouseStudio />;
    case "neighborhood":
      return <NeighborhoodExplorer />;
    case "lab":
      return <ModelLaboratory />;
    case "data":
      return <DataIntelligence />;
    case "diagnostics":
      return <DiagnosticsWorkspace />;
    case "xai":
      return <ExplainableAI />;
    case "insights":
      return <MarketInsights />;
    case "experiments":
      return <ExperimentCenter />;
    case "kaggle":
      return <KaggleStudio />;
    case "cloud":
      return <CloudWorkspace />;
    case "settings":
      return <SettingsWorkspace />;
    default:
      return null;
  }
}

export default function AppShell() {
  const { workspace, setWorkspace, webgl, panelOpen, setPanelOpen, bootstrap } = useStore();
  const [navOpen, setNavOpen] = useState(false);
  const [panelOverlay, setPanelOverlay] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const overlayMode = useMediaQuery("(max-width: 1679.98px)");
  const mod = useModKey();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setNavOpen(false);
        setPanelOverlay(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const navigate = (id: WorkspaceId) => {
    setWorkspace(id);
    setNavOpen(false);
  };
  const togglePanel = () => (overlayMode ? setPanelOverlay((v) => !v) : setPanelOpen(!panelOpen));
  const closePanel = () => (overlayMode ? setPanelOverlay(false) : setPanelOpen(false));
  const panelVisible = overlayMode ? panelOverlay : panelOpen;
  const needsWebgl = workspace === "earth" || workspace === "house" || workspace === "neighborhood";

  return (
    <div className="app-shell">
      <div className="app-backdrop">
        <span className="depth-orb" style={{ left: "6%", top: "8%", width: 420, height: 420, background: "var(--aurora-1)" }} />
        <span className="depth-orb" style={{ right: "4%", top: "30%", width: 340, height: 340, background: "var(--aurora-2)", animationDelay: "-5s" }} />
        <span className="depth-orb" style={{ left: "35%", bottom: "-8%", width: 480, height: 480, background: "var(--aurora-3)", animationDelay: "-9s" }} />
      </div>

      <Sidebar open={navOpen} onNavigate={navigate} onClose={() => setNavOpen(false)} />

      <div className="app-main">
        <TopBar mod={mod} panelVisible={panelVisible} onOpenNav={() => setNavOpen(true)} onOpenPalette={() => setPaletteOpen(true)} onTogglePanel={togglePanel} />
        <main className="app-content scroll-thin">
          <div key={workspace} className="app-content-inner depth-rise">
            {!webgl && needsWebgl ? (
              <div className="glass-sunken mb-4 rounded-xl border-l-2 border-l-[var(--warning)] px-4 py-2.5 text-small text-[var(--text-muted)]">
                WebGL is unavailable in this browser, so the 2D fallback renderer is active. Charts, tables and analytics are unaffected.
              </div>
            ) : null}
            {bootstrap && !bootstrap.hasDataset && workspace !== "cloud" && workspace !== "settings" ? <DatasetGate /> : renderWorkspace(workspace)}
          </div>
        </main>
        <StatusBar mod={mod} />
      </div>

      <ContextPanel docked={panelOpen} overlay={panelOverlay} onClose={closePanel} />

      <button
        type="button"
        className="app-scrim"
        data-nav={navOpen}
        data-panel={panelOverlay}
        tabIndex={-1}
        aria-label="Close panels"
        onClick={() => {
          setNavOpen(false);
          setPanelOverlay(false);
        }}
      />

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onTogglePanel={togglePanel} />
      <Toasts />
    </div>
  );
}
