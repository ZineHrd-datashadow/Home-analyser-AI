"use client";

/**
 * Cloud Workspace (authentication, projects, storage, synchronization) and
 * Settings (theme, motion, graphics quality, map providers, local data).
 */
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { api, fmtDate, fmtNum } from "@/lib/api";
import { Badge, DataTable, DisclosureNote, EmptyState, Field, GlassCard, Loading, NeuButton, PanelHeader, SectionTitle, Stat, Toggle, useFetch } from "@/components/ui";
import { usePalette } from "@/components/charts";

interface CloudOverview {
  signedIn: boolean;
  account: { email: string; displayName: string; id: string } | null;
  connection: string;
  lastSync: { at: string; status: string; message: string; entity: string } | null;
  projects: { id: string; name: string; description: string; createdAt: string; updatedAt: string }[];
  datasets: { id: string; name: string; split: string; rowCount: number; columnCount: number; source: string; createdAt: string }[];
  models: { id: string; name: string; algorithm: string; isActive: boolean; version: number; artifactPath: string | null; metrics: { rmsle?: number }; createdAt: string }[];
  experiments: number;
  predictions: number;
  syncs: { id: string; direction: string; entity: string; entityCount: number; status: string; message: string; createdAt: string }[];
  storage: { buckets: string[]; objects: number; estimatedBytes: number };
}

function AuthForms({ onDone }: { onDone: () => void }) {
  const { notify, refreshBootstrap, setUser } = useStore();
  const [mode, setMode] = useState<"login" | "register" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [token, setToken] = useState("");
  const [devToken, setDevToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") {
        const res = await api.post<{ user: { id: string; email: string; displayName: string } }>("auth/login", { email, password });
        setUser(res.user);
        notify(`Signed in as ${res.user.email}.`, "success");
        onDone();
      } else if (mode === "register") {
        const res = await api.post<{ user: { id: string; email: string; displayName: string } }>("auth/register", { email, password, displayName });
        setUser(res.user);
        notify(`Account created for ${res.user.email}. A default project was provisioned.`, "success");
        onDone();
      } else {
        if (!devToken && !token) {
          const res = await api.post<{ devToken?: string; note?: string }>("auth/reset-request", { email });
          setDevToken(res.devToken ?? null);
          notify(res.note ?? "Reset token issued.", "info");
        } else {
          await api.post("auth/reset-confirm", { token: token || devToken, password });
          notify("Password updated. You can sign in now.", "success");
          setMode("login");
          setDevToken(null);
        }
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassCard strong className="mx-auto w-full max-w-md">
      <PanelHeader eyebrow="Account authentication" title={mode === "login" ? "Sign in" : mode === "register" ? "Create account" : "Reset password"} subtitle="Credentials are hashed with scrypt and stored in PostgreSQL; sessions use httpOnly cookies." />
      <div className="grid gap-3 p-5">
        <div className="flex gap-2">
          {(["login", "register", "reset"] as const).map((m) => (
            <NeuButton key={m} size="sm" active={mode === m} onClick={() => { setMode(m); setError(null); setDevToken(null); }}>
              {m === "login" ? "Sign in" : m === "register" ? "Register" : "Reset"}
            </NeuButton>
          ))}
        </div>
        {mode === "register" ? (
          <Field label="display name">
            <input className="input-neu" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Analyst" />
          </Field>
        ) : null}
        <Field label="email">
          <input className="input-neu" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
        </Field>
        <Field label={mode === "reset" && (token || devToken) ? "new password" : "password"} hint="minimum 8 characters — never stored in plain text">
          <input className="input-neu" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} />
        </Field>
        {mode === "reset" && devToken ? (
          <Field label="single-use token" hint="No SMTP provider is configured in this deployment, so the token is shown once here instead of being emailed.">
            <input className="input-neu mono" value={token || devToken} onChange={(e) => setToken(e.target.value)} />
          </Field>
        ) : null}
        {error ? <p className="text-small text-[var(--danger)]">{error}</p> : null}
        <NeuButton tone="accent" size="lg" disabled={busy || !email || (!password && mode !== "reset")} onClick={() => void submit()}>
          {busy ? "Working…" : mode === "login" ? "Sign in" : mode === "register" ? "Create account" : devToken || token ? "Update password" : "Request reset token"}
        </NeuButton>
        <p className="text-caption leading-relaxed text-[var(--text-dim)]">
          Security model: the browser only holds an httpOnly session cookie. Passwords use scrypt; the Python API enforces account and project ownership. Configure DATABASE_URL in <span className="mono"> backend/.env</span> to connect the API to PostgreSQL or Supabase PostgreSQL.
        </p>
      </div>
    </GlassCard>
  );
}

export function CloudWorkspace() {
  const { user, setUser, notify, refreshBootstrap, setContext, bootstrap, theme } = useStore();
  const palette = usePalette();
  const overview = useFetch<CloudOverview>(() => api.get("cloud/overview"), [user?.id, theme]);
  const [busy, setBusy] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [projectDesc, setProjectDesc] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  useEffect(() => {
    setContext({
      title: "Cloud workspace",
      subtitle: overview.data?.signedIn ? "Synchronized account with project-scoped storage and row level security." : "Local-first mode — full functionality without an account or network.",
      items: [
        { label: "Account", value: overview.data?.account?.email ?? "local (offline)" },
        { label: "Connection", value: overview.data?.connection ?? "local-only", hint: "PostgreSQL-backed repository" },
        { label: "Projects", value: fmtNum(overview.data?.projects.length ?? 0) },
        { label: "Datasets", value: fmtNum(overview.data?.datasets.length ?? 0), hint: `${fmtNum((overview.data?.datasets ?? []).reduce((a, d) => a + d.rowCount, 0))} rows stored` },
        { label: "Models", value: fmtNum(overview.data?.models.length ?? 0), hint: `${overview.data?.models.filter((m) => m.isActive).length ?? 0} active` },
        { label: "Experiments", value: fmtNum(overview.data?.experiments ?? 0) },
        { label: "Predictions", value: fmtNum(overview.data?.predictions ?? 0) },
        { label: "Last sync", value: overview.data?.lastSync ? fmtDate(overview.data.lastSync.at) : "never", hint: overview.data?.lastSync?.message },
      ],
      notes: [
        "Datasets and trained models are stored in PostgreSQL and returned only through authenticated Python API endpoints.",
        "Synchronization never silently overwrites newer data: identical entities are reported as conflicts and skipped.",
      ],
      actions: overview.data?.signedIn
        ? [{ label: "Sync now", tone: "accent", onClick: () => void sync() }]
        : [{ label: "Sign in to synchronize", tone: "accent", onClick: () => notify("Use the sign-in form in the workspace to create or restore your account.", "info") }],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setContext, overview.data]);

  const sync = async () => {
    setBusy("sync");
    try {
      const res = await api.post<{ status: string; counts: Record<string, number>; conflicts: string[]; message: string }>("cloud/sync", {});
      notify(res.message, res.status === "success" ? "success" : res.status === "conflict" ? "info" : "error");
      overview.reload();
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const createProject = async () => {
    if (!projectName.trim()) return notify("Project name is required.", "error");
    setBusy("create");
    try {
      await api.post("cloud/project-create", { name: projectName, description: projectDesc });
      setProjectName("");
      setProjectDesc("");
      overview.reload();
      notify("Project created.", "success");
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  if (overview.loading) return <Loading label="Contacting cloud repository…" />;
  const data = overview.data!;

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Cloud Workspace</p>
          <h1 className="page-title">Projects, storage & synchronization</h1>
          <p className="page-lede">
            Local-first architecture: every feature works offline. Signing in adds durable, ownership-scoped cloud storage for projects, models,
            experiments, predictions and diagnostics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={data.signedIn ? "success" : "warning"}>
            <span className={`h-1.5 w-1.5 rounded-full ${data.signedIn ? "bg-[var(--success)]" : "bg-[var(--warning)]"}`} />
            {data.connection}
          </Badge>
          <NeuButton tone="accent" disabled={!data.signedIn || busy !== null} onClick={() => void sync()}>
            {busy === "sync" ? "Synchronizing…" : "Sync now"}
          </NeuButton>
          {data.signedIn ? (
            <NeuButton
              onClick={async () => {
                await api.post("auth/logout");
                setUser(null);
                await refreshBootstrap();
                overview.reload();
                notify("Signed out — the local workspace remains fully functional.", "info");
              }}
            >
              Sign out
            </NeuButton>
          ) : null}
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="Projects" value={fmtNum(data.projects.length)} />
        <Stat label="Datasets" value={fmtNum(data.datasets.length)} tone="accent" hint={`${fmtNum(data.datasets.reduce((a, d) => a + d.rowCount, 0))} rows`} />
        <Stat label="Models" value={fmtNum(data.models.length)} hint={`${data.models.filter((m) => m.isActive).length} active`} />
        <Stat label="Experiments" value={fmtNum(data.experiments)} />
        <Stat label="Predictions" value={fmtNum(data.predictions)} tone="copper" />
      </div>

      {!data.signedIn ? (
        <AuthForms onDone={() => { void refreshBootstrap(); overview.reload(); }} />
      ) : (
        <div className="grid gap-4 @5xl:grid-cols-2">
          <GlassCard>
            <PanelHeader eyebrow="Projects" title="Your cloud projects" subtitle="Ownership-scoped: you can only see and modify your own rows" />
            <div className="grid gap-3 p-4">
              <div className="grid gap-2 @xl:grid-cols-[1fr_1fr_auto]">
                <Field label="name">
                  <input className="input-neu" value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="e.g. Ames Q3 valuation study" />
                </Field>
                <Field label="description">
                  <input className="input-neu" value={projectDesc} onChange={(e) => setProjectDesc(e.target.value)} placeholder="optional" />
                </Field>
                <div className="flex items-end">
                  <NeuButton tone="accent" disabled={busy !== null} onClick={() => void createProject()}>Create</NeuButton>
                </div>
              </div>
              {data.projects.map((p) => (
                <div key={p.id} className={`glass-sunken rounded-xl px-3.5 py-2.5 ${p.id === bootstrap?.projectId ? "border-[var(--accent)]" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {editing === p.id ? (
                        <input className="input-neu py-1" value={editName} onChange={(e) => setEditName(e.target.value)} />
                      ) : (
                        <p className="truncate text-ui font-semibold text-[var(--text)]">{p.name}</p>
                      )}
                      <p className="mono mt-0.5 truncate text-caption text-[var(--text-dim)]">{p.id} · created {fmtDate(p.createdAt)}</p>
                      {p.description ? <p className="mt-1 text-small leading-snug text-[var(--text-muted)]">{p.description}</p> : null}
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      {p.id === bootstrap?.projectId ? <Badge tone="accent">active</Badge> : null}
                      {editing === p.id ? (
                        <>
                          <NeuButton size="sm" tone="accent" onClick={async () => { await api.post("cloud/project-update", { projectId: p.id, name: editName }); setEditing(null); overview.reload(); notify("Project renamed.", "success"); }}>Save</NeuButton>
                          <NeuButton size="sm" onClick={() => setEditing(null)}>Cancel</NeuButton>
                        </>
                      ) : (
                        <>
                          <NeuButton size="sm" onClick={() => { setEditing(p.id); setEditName(p.name); }}>Rename</NeuButton>
                          <NeuButton size="sm" disabled={p.id === bootstrap?.projectId} onClick={async () => { if (!confirm(`Delete project "${p.name}" and all its data?`)) return; await api.post("cloud/project-delete", { projectId: p.id }); overview.reload(); notify("Project deleted (cascade).", "success"); }}>Delete</NeuButton>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>

          <div className="grid content-start gap-4">
            <GlassCard>
              <PanelHeader eyebrow="Storage" title="Private buckets" subtitle="Datasets and artifacts are never publicly accessible" />
              <div className="grid gap-2 p-4">
                {data.storage.buckets.map((b) => (
                  <div key={b} className="glass-sunken flex items-center justify-between rounded-lg px-3 py-2">
                    <span className="mono text-small text-[var(--text-muted)]">{b}/</span>
                    <Badge tone="neutral">private</Badge>
                  </div>
                ))}
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <Stat label="Objects" value={fmtNum(data.storage.objects)} />
                  <Stat label="Estimated size" value={`${(data.storage.estimatedBytes / 1024 / 1024).toFixed(2)} MB`} tone="accent" />
                </div>
              </div>
            </GlassCard>

            <GlassCard>
              <PanelHeader eyebrow="Synchronization" title="History" subtitle="Push direction with conflict detection — newer local data is never overwritten" />
              <DataTable
                maxHeight={240}
                rows={data.syncs as unknown as Record<string, unknown>[]}
                columns={[
                  { key: "createdAt", label: "when", render: (r) => <span className="mono text-caption">{fmtDate(String(r.createdAt))}</span> },
                  { key: "entity", label: "entity" },
                  { key: "entityCount", label: "objects", align: "right" },
                  { key: "status", label: "status", render: (r) => <Badge tone={String(r.status) === "success" ? "success" : String(r.status) === "conflict" ? "warning" : "danger"}>{String(r.status)}</Badge> },
                  { key: "message", label: "message", render: (r) => <span className="text-caption leading-snug text-[var(--text-muted)]">{String(r.message)}</span> },
                ]}
              />
            </GlassCard>
          </div>
        </div>
      )}

      <div className="grid gap-4 @5xl:grid-cols-2">
        <GlassCard>
          <PanelHeader eyebrow="Datasets" title="Stored dataset metadata" subtitle="Row counts and schema fingerprints recorded at import time" />
          <DataTable
            maxHeight={260}
            rows={data.datasets as unknown as Record<string, unknown>[]}
            columns={[
              { key: "name", label: "dataset", render: (r) => <span className="text-[var(--text)]">{String(r.name)}</span> },
              { key: "split", label: "split", render: (r) => <Badge tone={String(r.split) === "train" ? "accent" : "neutral"}>{String(r.split)}</Badge> },
              { key: "rowCount", label: "rows", align: "right", render: (r) => fmtNum(Number(r.rowCount)) },
              { key: "columnCount", label: "cols", align: "right" },
              { key: "source", label: "source" },
              { key: "createdAt", label: "imported", render: (r) => <span className="mono text-caption">{fmtDate(String(r.createdAt))}</span> },
            ]}
          />
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Models & predictions" title="Cloud artifacts" subtitle="Downloadable model metadata and prediction history" />
          <div className="grid gap-2 p-4">
            {data.models.length ? data.models.map((m) => (
              <div key={m.id} className={`glass-sunken rounded-xl px-3 py-2 ${m.isActive ? "border-[var(--accent)]" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-body font-semibold text-[var(--text)]">{m.name}</p>
                  {m.isActive ? <Badge tone="accent">active</Badge> : <Badge>v{m.version}</Badge>}
                </div>
                <p className="mono mt-0.5 text-caption text-[var(--text-dim)]">
                  {m.algorithm} · RMSLE {m.metrics.rmsle?.toFixed(4) ?? "—"} · {m.artifactPath ?? "local artifact"}
                </p>
              </div>
            )) : <EmptyState title="No cloud models" message="Train a model, then synchronize to push its artifact metadata here." />}
          </div>
        </GlassCard>
      </div>

      <DisclosureNote>
        Offline behaviour: with no network or no account, the platform keeps full prediction, diagnostics, 3D and export capability against the local
        PostgreSQL workspace. Cloud services that require external credentials (SMTP for password reset emails, hosted Supabase, tile providers) are
        documented as optional and degrade gracefully with an explicit notice instead of failing silently.
      </DisclosureNote>
    </div>
  );
}

export function SettingsWorkspace() {
  const { theme, setTheme, reducedMotion, setReducedMotion, graphics, setGraphics, mapProvider, setMapProvider, notify, bootstrap, setContext, refreshBootstrap } = useStore();
  const palette = usePalette();
  const [providerDraft, setProviderDraft] = useState(mapProvider);
  const [autoSync, setAutoSync] = useState(Boolean((bootstrap?.preferences as { autoSync?: boolean })?.autoSync));

  useEffect(() => {
    setContext({
      title: "Settings",
      subtitle: "Design tokens, motion, graphics quality, map providers and local data management.",
      items: [
        { label: "Theme", value: theme },
        { label: "Reduced motion", value: reducedMotion ? "enabled" : "disabled" },
        { label: "Graphics quality", value: graphics, hint: "affects globe tessellation, shadows and pixel ratio" },
        { label: "Map provider", value: providerDraft.slice(0, 34) + (providerDraft.length > 34 ? "…" : ""), hint: "configurable — never hard-coded credentials" },
        { label: "Automatic sync", value: autoSync ? "on" : "off" },
      ],
      notes: ["Preferences persist in user_settings (theme + JSONB preferences) and are restored on the next launch.", "Map provider keys must be supplied by you; the application never embeds secret provider credentials in source code."],
    });
  }, [setContext, theme, reducedMotion, graphics, providerDraft, autoSync]);

  const persist = async (preferences: Record<string, unknown>, nextTheme: "dark" | "light" = theme) => {
    try {
      await api.post("cloud/settings", { theme: nextTheme, preferences: { ...(bootstrap?.preferences ?? {}), ...preferences } });
      await refreshBootstrap();
      notify("Preferences saved.", "success");
    } catch (err) {
      notify((err as Error).message, "error");
    }
  };

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Settings</p>
          <h1 className="page-title">Appearance, performance & providers</h1>
          <p className="page-lede">Theme, motion, graphics quality, map providers and the state of your local workspace.</p>
        </div>
      </div>

      <div className="grid gap-4 @5xl:grid-cols-3">
        <GlassCard>
          <PanelHeader eyebrow="Visual identity" title="Theme & motion" subtitle="Glassmorphism · 3D UI · spatial UI · neumorphism" />
          <div className="grid gap-4 p-4">
            <div className="flex gap-2">
              {(["dark", "light"] as const).map((t) => (
                <NeuButton key={t} active={theme === t} tone={theme === t ? "accent" : "neutral"} onClick={() => { setTheme(t); void persist({}, t); }}>
                  {t === "dark" ? "Midnight navy" : "Warm ivory"}
                </NeuButton>
              ))}
            </div>
            <Toggle checked={reducedMotion} onChange={(v) => { setReducedMotion(v); void persist({ reducedMotion: v }); }} label="Reduced motion (disables non-essential animation)" />
            <div>
              <SectionTitle>Accent preview</SectionTitle>
              <div className="flex flex-wrap gap-2">
                {["--teal", "--turquoise", "--copper", "--copper-soft", "--ivory", "--info", "--success", "--danger"].map((v) => (
                  <span key={v} className="h-8 w-8 rounded-xl border border-[var(--border)]" style={{ background: `var(${v})` }} title={v} />
                ))}
              </div>
              <p className="mt-2 text-caption text-[var(--text-dim)]">
                Typography: Outfit (display) · Inter (body) · Manrope (UI) · JetBrains Mono (numeric). All tokens are centralized in globals.css.
              </p>
            </div>
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Performance" title="3D & geospatial quality" subtitle="Tune for ordinary desktop hardware" />
          <div className="grid gap-4 p-4">
            <div className="flex gap-2">
              {(["low", "balanced", "high"] as const).map((g) => (
                <NeuButton key={g} active={graphics === g} tone={graphics === g ? "accent" : "neutral"} onClick={() => { setGraphics(g); void persist({ graphics: g }); }}>
                  {g}
                </NeuButton>
              ))}
            </div>
            <div className="glass-sunken rounded-xl px-3 py-2.5 text-small leading-relaxed text-[var(--text-muted)]">
              <p><span className="text-[var(--text)]">low</span> — 40-segment globe, no antialiasing, 1× pixel ratio, shadows disabled, on-demand rendering, moving light streaks paused.</p>
              <p className="mt-1"><span className="text-[var(--text)]">balanced</span> — 64 segments, antialiased, 1.5× pixel ratio, soft shadows on the house model.</p>
              <p className="mt-1"><span className="text-[var(--text)]">high</span> — 96 segments, 2× pixel ratio, 2048px shadow maps, 3,200 stars, anisotropic textures.</p>
            </div>
            <Toggle checked={autoSync} onChange={(v) => { setAutoSync(v); void persist({ autoSync: v }); }} label="Automatic cloud synchronization" />
            <DisclosureNote>
              A 2D fallback (MapLibre flat map plus SVG charts) is used automatically when WebGL is unavailable, and continuous animation is skipped
              when reduced motion is enabled.
            </DisclosureNote>
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Providers" title="Map & external services" subtitle="Keys stay in your environment — never in source code" />
          <div className="grid gap-3 p-4">
            <Field label="raster tile URL template" hint="Used by flat-map mode. Default is OpenStreetMap; respect the provider's usage policy and supply your own key where required.">
              <input className="input-neu mono text-small" value={providerDraft} onChange={(e) => setProviderDraft(e.target.value)} />
            </Field>
            <div className="flex gap-2">
              <NeuButton size="sm" tone="accent" onClick={() => { setMapProvider(providerDraft); void persist({ mapProvider: providerDraft }); }}>Apply provider</NeuButton>
              <NeuButton size="sm" onClick={() => { setProviderDraft("https://tile.openstreetmap.org/{z}/{x}/{y}.png"); setMapProvider("https://tile.openstreetmap.org/{z}/{x}/{y}.png"); }}>Reset to OSM</NeuButton>
            </div>
            <div className="glass-sunken rounded-xl px-3 py-2.5">
              <p className="eyebrow mb-1.5">Environment configuration</p>
              <pre className="mono text-caption leading-relaxed text-[var(--text-muted)]">{`DATABASE_URL=postgresql://…        # required
SESSION_SECRET=                   # server-side session signing secret

MAP_PROVIDER_URL=                  # optional tile provider`}</pre>
            </div>
            <p className="text-caption leading-relaxed text-[var(--text-dim)]">
              The Python API enforces ownership for every request. The schema migration in <span className="mono"> backend/migrations/0001_estatiq_python.sql</span> creates the PostgreSQL tables used by this application.
            </p>
          </div>
        </GlassCard>
      </div>

      <GlassCard>
        <PanelHeader eyebrow="Local data" title="Workspace management" subtitle="Originals are preserved; derived working copies are rebuilt from the repair log" />
        <div className="grid gap-3 p-4 @xl:grid-cols-3">
          <div className="glass-sunken rounded-xl px-3 py-2.5">
            <p className="eyebrow">Applied repairs</p>
            <p className="mono mt-1 text-small text-[var(--text)]">{(bootstrap?.appliedRepairs ?? []).map((r) => r.operation).join(", ") || "none"}</p>
          </div>
          <div className="glass-sunken rounded-xl px-3 py-2.5">
            <p className="eyebrow">Training rows in use</p>
            <p className="mono mt-1 text-small text-[var(--text)]">{fmtNum(bootstrap?.dataset.rows ?? 0)}</p>
          </div>
          <div className="glass-sunken rounded-xl px-3 py-2.5">
            <p className="eyebrow">Palette check</p>
            <p className="mono mt-1 text-small" style={{ color: palette.accent }}>{theme} tokens active</p>
          </div>
          <div className="@xl:col-span-3 flex flex-wrap gap-2">
            <NeuButton onClick={() => void refreshBootstrap()}>Reload workspace metadata</NeuButton>
            <NeuButton onClick={() => void api.post("cloud/sync", {}).then(() => notify("Synchronization attempted.", "info")).catch((e: Error) => notify(e.message, "error"))}>Attempt sync</NeuButton>
          </div>
        </div>
      </GlassCard>
    </div>
  );
}
