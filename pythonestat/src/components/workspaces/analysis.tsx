"use client";

/**
 * Data Intelligence · AI Diagnostics (+ anomaly detection) · Explainable AI ·
 * Market Insights.
 */
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { api, fmtDate, fmtNum, fmtRmsle, fmtUSD } from "@/lib/api";
import { COLUMN_DESCRIPTIONS, NEIGHBORHOOD_NAMES } from "@/lib/ames/meta";
import type { AmesRow } from "@/lib/types";
import type { AnomalyRow, Finding, PredictionResponse } from "@/lib/api";
import { Badge, DataTable, DisclosureNote, EmptyState, Field, GlassCard, Loading, NeuButton, PanelHeader, ProgressBar, SectionTitle, SeverityBadge, Stat, useFetch } from "@/components/ui";
import { ActualVsPredicted, ContributionBars, GroupedBarChart, HeatStrip, HistogramChart, PriceLineChart, RadialGauge, Sparkline, usePalette } from "@/components/charts";

interface ProfileColumn {
  column: string;
  type: string;
  missing: number;
  missingPct: number;
  unique: number;
  constant: boolean;
  stats: { count: number; mean: number; median: number; min: number; max: number; p25: number; p75: number; std: number } | null;
  categories: { value: string; count: number }[];
}

interface ProfileResponse {
  columns: ProfileColumn[];
  missing: ProfileColumn[];
  summary: {
    rows: number;
    testRows: number;
    columns: number;
    numericColumns: number;
    categoricalColumns: number;
    missingCells: number;
    missingPct: number;
    constantColumns: string[];
    prices: { min: number; max: number; mean: number; median: number; p25: number; p75: number };
  };
}

export function DataIntelligence() {
  const { bootstrap, setContext, notify, globalQuery, setSelectedNeighborhood, setWorkspace, selectedRecordId, setSelectedRecordId, patchDraft } = useStore();
  const profile = useFetch<ProfileResponse>(() => api.get("data/profile"), []);
  const [search, setSearch] = useState(globalQuery);
  const [sort, setSort] = useState("SalePrice");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [offset, setOffset] = useState(0);
  const [neighborhood, setNeighborhood] = useState<string>("");
  const records = useFetch<{ total: number; rows: { id: number; price: number | null; row: AmesRow }[] }>(
    () => api.get("data/records", { limit: 25, offset, sort, dir, search: search || undefined, neighborhood: neighborhood || undefined }),
    [offset, sort, dir, search, neighborhood],
  );

  useEffect(() => {
    if (globalQuery) setSearch(globalQuery);
  }, [globalQuery]);

  useEffect(() => {
    setContext({
      title: "Data intelligence",
      subtitle: "Schema validation, profiling and record browsing over the imported Kaggle files.",
      items: [
        { label: "Rows", value: fmtNum(profile.data?.summary.rows ?? 0), hint: `${fmtNum(profile.data?.summary.testRows ?? 0)} test rows` },
        { label: "Columns", value: fmtNum(profile.data?.summary.columns ?? 0), hint: `${profile.data?.summary.numericColumns ?? 0} numeric · ${profile.data?.summary.categoricalColumns ?? 0} categorical` },
        { label: "Missing cells", value: fmtNum(profile.data?.summary.missingCells ?? 0), hint: `${(profile.data?.summary.missingPct ?? 0).toFixed(2)}% of the matrix` },
        { label: "Constant columns", value: fmtNum(profile.data?.summary.constantColumns.length ?? 0) },
        { label: "Price range", value: profile.data ? `${fmtUSD(profile.data.summary.prices.min)} – ${fmtUSD(profile.data.summary.prices.max)}` : "—" },
        { label: "Filtered view", value: `${fmtNum(records.data?.total ?? 0)} rows`, hint: search ? `search "${search}"` : neighborhood ? NEIGHBORHOOD_NAMES[neighborhood] ?? neighborhood : "no filter" },
      ],
      notes: ["Originals are never modified: imports create new dataset rows, repairs produce derived copies, and every mutation is logged.", "Sorting, searching and neighbourhood filtering run server-side over the real records."],
      actions: [{ label: "Run diagnostics", tone: "accent", onClick: () => setWorkspace("diagnostics") }],
    });
  }, [setContext, profile.data, records.data, search, neighborhood, setWorkspace]);

  const columnsToShow = ["Id", "Neighborhood", "GrLivArea", "OverallQual", "YearBuilt", "GarageCars", "TotalBsmtSF", "LotArea", "SalePrice"];

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Data Intelligence</p>
          <h1 className="page-title">Dataset profiling & record browser</h1>
          <p className="page-lede">
            {bootstrap?.dataset.name} · {fmtNum(bootstrap?.dataset.rows ?? 0)} training records · {fmtNum(bootstrap?.dataset.columns ?? 0)} columns · imported {bootstrap?.datasets[0] ? fmtDate(bootstrap.datasets[0].createdAt) : "—"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input className="input-neu w-56" placeholder="Search any value…" value={search} onChange={(e) => { setSearch(e.target.value); setOffset(0); }} />
          <select className="input-neu w-44" value={neighborhood} onChange={(e) => { setNeighborhood(e.target.value); setOffset(0); }}>
            <option value="">All neighbourhoods</option>
            {Object.entries(NEIGHBORHOOD_NAMES).map(([code, name]) => (
              <option key={code} value={code}>{name}</option>
            ))}
          </select>
          <select className="input-neu w-40" value={sort} onChange={(e) => setSort(e.target.value)}>
            {columnsToShow.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <NeuButton size="sm" onClick={() => setDir((d) => (d === "asc" ? "desc" : "asc"))}>{dir === "asc" ? "↑ asc" : "↓ desc"}</NeuButton>
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="Records" value={fmtNum(profile.data?.summary.rows ?? 0)} />
        <Stat label="Features" value={fmtNum(profile.data?.summary.columns ?? 0)} tone="accent" />
        <Stat label="Missing %" value={`${(profile.data?.summary.missingPct ?? 0).toFixed(2)}%`} tone="copper" />
        <Stat label="Median price" value={fmtUSD(profile.data?.summary.prices.median ?? 0)} />
        <Stat label="IQR" value={profile.data ? `${fmtUSD(profile.data.summary.prices.p25)}–${fmtUSD(profile.data.summary.prices.p75)}` : "—"} />
      </div>

      <div className="grid gap-4 @5xl:grid-cols-[1.4fr_1fr]">
        <GlassCard>
          <PanelHeader eyebrow="Records" title={`${fmtNum(records.data?.total ?? 0)} matching sales`} subtitle="Click a row to load its full feature vector into the Valuation Studio" right={
            <div className="flex gap-1">
              <NeuButton size="sm" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 25))}>‹</NeuButton>
              <NeuButton size="sm" disabled={(records.data?.total ?? 0) <= offset + 25} onClick={() => setOffset((o) => o + 25)}>›</NeuButton>
            </div>
          } />
          {records.loading ? (
            <div className="p-4"><Loading /></div>
          ) : (
            <DataTable
              maxHeight={520}
              rows={(records.data?.rows ?? []).map((r) => ({ ...r.row, Id: r.id, SalePrice: r.price })) as unknown as Record<string, unknown>[]}
              onRowClick={(r) => {
                setSelectedRecordId(Number(r.Id));
                patchDraft(r as unknown as AmesRow);
                notify(`Record Id ${String(r.Id)} loaded into the valuation draft.`, "info");
              }}
              columns={columnsToShow.map((c) => ({
                key: c,
                label: c,
                align: (c === "Neighborhood" ? "left" : "right") as "left" | "right",
                render: (row) =>
                  selectedRecordId === Number(row.Id) && c === "Id" ? (
                    <span className="text-[var(--accent)]">{String(row[c] ?? "—")}</span>
                  ) : c === "SalePrice" ? (
                    <span className="text-[var(--accent)]">{row[c] === null ? "—" : fmtUSD(Number(row[c]))}</span>
                  ) : c === "Neighborhood" ? (
                    NEIGHBORHOOD_NAMES[String(row[c])] ?? String(row[c] ?? "—")
                  ) : (
                    String(row[c] ?? "—")
                  ),
              }))}
            />
          )}
        </GlassCard>

        <div className="grid content-start gap-4">
          <GlassCard>
            <PanelHeader eyebrow="Profiling" title="Column quality" subtitle="Missingness, cardinality and distribution per column" />
            <div className="scroll-thin max-h-[380px] overflow-y-auto p-3">
              {(profile.data?.columns ?? []).map((c) => (
                <div key={c.column} className="mb-2 rounded-xl px-2 py-1.5 hover:bg-[var(--surface)]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="mono truncate text-small font-semibold text-[var(--text)]">{c.column}</p>
                    <div className="flex items-center gap-1.5">
                      {c.constant ? <Badge tone="warning">constant</Badge> : null}
                      <Badge tone="neutral">{c.type}</Badge>
                    </div>
                  </div>
                  {COLUMN_DESCRIPTIONS[c.column] ? <p className="mt-0.5 text-caption leading-snug text-[var(--text-dim)]">{COLUMN_DESCRIPTIONS[c.column]}</p> : null}
                  {c.stats ? (
                    <p className="mono mt-0.5 text-caption text-[var(--text-muted)]">
                      μ {fmtNum(c.stats.mean, 1)} · med {fmtNum(c.stats.median, 1)} · σ {fmtNum(c.stats.std, 1)} · [{fmtNum(c.stats.min)}, {fmtNum(c.stats.max)}]
                    </p>
                  ) : (
                    <p className="mono mt-0.5 truncate text-caption text-[var(--text-muted)]">
                      {c.unique} levels · top: {c.categories.slice(0, 3).map((x) => `${x.value} (${x.count})`).join(", ")}
                    </p>
                  )}
                  {c.missing > 0 ? (
                    <div className="mt-1 flex items-center gap-2">
                      <div className="flex-1"><ProgressBar value={c.missingPct / 100} tone={c.missingPct > 15 ? "danger" : "copper"} /></div>
                      <span className="mono w-14 text-right text-caption text-[var(--text-dim)]">{c.missingPct.toFixed(1)}%</span>
                    </div>
                  ) : null}
                </div>
              ))}
              {profile.loading ? <Loading /> : null}
            </div>
          </GlassCard>

          <GlassCard>
            <PanelHeader eyebrow="Import" title="Bring your own CSV" subtitle="train.csv / test.csv / data_description.txt schema is validated on import" />
            <div className="grid gap-2 p-4">
              <NeuButton onClick={() => setWorkspace("kaggle")}>Open Kaggle Studio import</NeuButton>
              <DisclosureNote>Expected columns: Id, 79 explanatory variables and SalePrice (training only). Rows with a missing target are rejected for training imports.</DisclosureNote>
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}

export function DiagnosticsWorkspace() {
  const { setContext, notify, bootstrap, refreshBootstrap, setWorkspace } = useStore();
  const palette = usePalette();
  const [scope, setScope] = useState<"all" | "dataset" | "model">("all");
  const [methods, setMethods] = useState<string[]>(["isolation", "statistical", "residual"]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const diagnostics = useFetch<{ findings: Finding[]; health: { score: number; grade: string; counts: Record<string, number> }; activeModel: string | null }>(() => api.get("data/diagnostics"), [bootstrap?.activeModel?.createdAt], true);
  const anomalies = useFetch<{ anomalies: AnomalyRow[]; summary: Record<string, unknown> }>(
    () => api.get("data/anomalies", { limit: 40, methods: methods.join(",") }),
    [methods.join(","), bootstrap?.activeModel?.createdAt],
  );
  const repairs = useFetch<{ appliedRepairs: { operation: string }[] }>(() => Promise.resolve({ appliedRepairs: bootstrap?.appliedRepairs ?? [] }), [bootstrap]);

  const findings = useMemo(() => (diagnostics.data?.findings ?? []).filter((f) => scope === "all" || f.scope === scope), [diagnostics.data, scope]);

  useEffect(() => {
    setContext({
      title: "AI diagnostics engine",
      subtitle: "Rule-based and statistical findings for both the dataset and the active model, each with evidence and a suggested correction.",
      items: [
        { label: "Dataset health", value: diagnostics.data ? `${diagnostics.data.health.score}/100 (${diagnostics.data.health.grade})` : "computing…" },
        { label: "Findings", value: fmtNum(diagnostics.data?.findings.length ?? 0), hint: `${(diagnostics.data?.findings ?? []).filter((f) => f.repairable).length} auto-repairable` },
        { label: "Anomalies flagged", value: fmtNum(anomalies.data?.anomalies.length ?? 0), hint: `${String((anomalies.data?.summary as { flagged?: number })?.flagged ?? 0)} of ${String((anomalies.data?.summary as { scanned?: number })?.scanned ?? 0)} scanned` },
        { label: "Active repairs", value: fmtNum(bootstrap?.appliedRepairs.length ?? 0), hint: (bootstrap?.appliedRepairs ?? []).map((r) => r.operation).join(", ") || "none" },
        { label: "Model scope", value: diagnostics.data?.activeModel ?? "no model" },
      ],
      notes: [
        "Repairs never overwrite the imported dataset: they are stored as an ordered operation list and applied to a derived working copy before training.",
        "Anomaly categories distinguish data-entry errors, legitimately unusual properties, model errors and out-of-distribution observations.",
      ],
      actions: [
        { label: "Re-run diagnostics", tone: "accent", onClick: () => { diagnostics.reload(); anomalies.reload(); } },
        { label: "Reset repairs", onClick: async () => { await api.post("data/reset-repairs"); await refreshBootstrap(); notify("All repairs cleared — the original dataset is used again.", "success"); } },
      ],
    });
  }, [setContext, diagnostics, anomalies.data, bootstrap, refreshBootstrap, notify]);

  const applyRepair = async (finding: Finding) => {
    if (!finding.repair) return;
    try {
      await api.post("data/repair", { operations: [finding.repair], approved: true });
      await refreshBootstrap();
      notify(`Repair "${finding.repair.operation}" approved and applied to the working copy. Originals untouched.`, "success");
      diagnostics.reload();
    } catch (err) {
      notify((err as Error).message, "error");
    }
  };

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    (anomalies.data?.anomalies ?? []).forEach((a) => map.set(a.category, (map.get(a.category) ?? 0) + 1));
    return [...map.entries()];
  }, [anomalies.data]);

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">AI Diagnostics</p>
          <h1 className="page-title">Dataset & model diagnostic engine</h1>
          <p className="page-lede">
            Problem · severity · evidence · affected features · explanation · suggested correction · optional verified repair.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["all", "dataset", "model"] as const).map((s) => (
            <NeuButton key={s} size="sm" active={scope === s} onClick={() => setScope(s)}>{s}</NeuButton>
          ))}
          <NeuButton size="sm" tone="accent" disabled={diagnostics.loading} onClick={() => diagnostics.reload()}>Re-run</NeuButton>
        </div>
      </div>

      <div className="grid gap-4 @5xl:grid-cols-[320px_1fr]">
        <div className="grid content-start gap-4">
          <GlassCard>
            <PanelHeader eyebrow="Health index" title="Dataset health" subtitle="Weighted penalty across severities" />
            <div className="p-4">
              {diagnostics.loading ? <Loading /> : diagnostics.data ? (
                <>
                  <RadialGauge value={diagnostics.data.health.score} label="health" tone={diagnostics.data.health.score >= 78 ? "accent" : diagnostics.data.health.score >= 55 ? "copper" : "danger"} sublabel={`Grade ${diagnostics.data.health.grade}`} />
                  <div className="mt-3 grid gap-1.5">
                    {(["critical", "high", "medium", "low", "info"] as const).map((sev) => (
                      <div key={sev} className="flex items-center gap-2">
                        <span className={`w-14 text-caption uppercase sev-${sev}`}>{sev}</span>
                        <div className="flex-1"><ProgressBar value={(diagnostics.data!.health.counts[sev] ?? 0) / Math.max(diagnostics.data!.findings.length, 1)} tone={sev === "critical" || sev === "high" ? "danger" : "accent"} /></div>
                        <span className="mono w-5 text-right text-small">{diagnostics.data!.health.counts[sev] ?? 0}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          </GlassCard>

          <GlassCard>
            <PanelHeader eyebrow="Anomaly summary" title="Detection methods" subtitle="Isolation Forest · robust statistics · residual analysis" />
            <div className="grid gap-2 p-4">
              {["isolation", "statistical", "residual", "lof"].map((m) => (
                <label key={m} className="flex items-center justify-between gap-2 rounded-xl px-1 py-1">
                  <span className="text-body text-[var(--text-muted)]">{m === "lof" ? "Local Outlier Factor (slower)" : m}</span>
                  <input type="checkbox" className="accent-[var(--accent)]" checked={methods.includes(m)} onChange={(e) => setMethods((prev) => (e.target.checked ? [...prev, m] : prev.filter((x) => x !== m)))} />
                </label>
              ))}
              <div className="mt-2 grid gap-1.5">
                {categoryCounts.map(([cat, count]) => (
                  <div key={cat} className="glass-sunken flex items-center justify-between rounded-lg px-3 py-1.5">
                    <span className="text-small text-[var(--text-muted)]">{cat}</span>
                    <span className="mono text-body text-[var(--accent)]">{count}</span>
                  </div>
                ))}
                {!categoryCounts.length ? <p className="text-small text-[var(--text-dim)]">No anomalies flagged with the current methods.</p> : null}
              </div>
              {anomalies.data?.summary ? (
                <p className="mono text-caption leading-relaxed text-[var(--text-dim)]">
                  scanned {String(anomalies.data.summary.scanned)} · duplicates {String(anomalies.data.summary.duplicates)} · iso mean {Number(anomalies.data.summary.isoMean ?? 0).toFixed(3)}
                  {anomalies.data.summary.residualStd ? ` · residual σ ${Number(anomalies.data.summary.residualStd).toFixed(3)}` : ""}
                </p>
              ) : null}
            </div>
          </GlassCard>

          <GlassCard>
            <PanelHeader eyebrow="Repair log" title="Applied operations" subtitle="Ordered, reversible, originals preserved" />
            <div className="grid gap-2 p-4">
              {repairs.data?.appliedRepairs.length ? repairs.data.appliedRepairs.map((r, i) => (
                <div key={i} className="glass-sunken rounded-lg px-3 py-2 text-small text-[var(--text-muted)]">
                  <span className="mono text-[var(--accent)]">{i + 1}.</span> {r.operation}
                </div>
              )) : <p className="text-small text-[var(--text-dim)]">No repairs applied. The raw imported dataset is in use.</p>}
            </div>
          </GlassCard>
        </div>

        <div className="grid content-start gap-4">
          <GlassCard>
            <PanelHeader eyebrow="Findings" title={`${findings.length} diagnostic findings`} subtitle="Expand a finding for evidence, affected features and the recommended correction" />
            <div className="grid gap-2 p-4">
              {diagnostics.loading ? <Loading label="Executing diagnostic rules…" /> : findings.length ? findings.map((f) => (
                <div key={f.id} className={`glass-sunken rounded-xl px-3.5 py-3 ${expanded === f.id ? "border-[var(--accent)]" : ""}`}>
                  <button type="button" className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setExpanded(expanded === f.id ? null : f.id)}>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={f.severity} />
                        <Badge tone="neutral">{f.scope}</Badge>
                        <Badge tone="neutral">{f.category}</Badge>
                        {f.repairable ? <Badge tone="success">auto-repairable</Badge> : null}
                      </span>
                      <span className="mt-1.5 block text-ui font-semibold text-[var(--text)]">{f.title}</span>
                    </span>
                    <span className="text-[var(--text-dim)]">{expanded === f.id ? "−" : "+"}</span>
                  </button>
                  {expanded === f.id ? (
                    <div className="mt-3 grid gap-2.5">
                      <p className="text-body leading-relaxed text-[var(--text-muted)]">{f.description}</p>
                      {f.affectedFeatures.length ? (
                        <div>
                          <p className="eyebrow mb-1">Affected features</p>
                          <div className="flex flex-wrap gap-1.5">{f.affectedFeatures.slice(0, 18).map((x) => <Badge key={x} tone="accent">{x}</Badge>)}</div>
                        </div>
                      ) : null}
                      <div>
                        <p className="eyebrow mb-1">Evidence</p>
                        <pre className="mono scroll-thin max-h-44 overflow-auto rounded-lg bg-[var(--surface-sunken)] p-2.5 text-caption leading-relaxed text-[var(--text-muted)]">{JSON.stringify(f.evidence, null, 2)}</pre>
                      </div>
                      <div className="glass rounded-xl border-l-2 border-l-[var(--accent)] px-3 py-2">
                        <p className="eyebrow mb-1">Suggested correction</p>
                        <p className="text-small leading-relaxed text-[var(--text)]">{f.recommendation}</p>
                      </div>
                      {f.repairable && f.repair ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <NeuButton size="sm" tone="accent" onClick={() => void applyRepair(f)}>Approve & apply repair</NeuButton>
                          <span className="text-caption text-[var(--text-dim)]">Operation: <span className="mono">{f.repair.operation}</span> — applied to a derived working copy, logged in repair history.</span>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )) : <EmptyState title="No findings" message="All diagnostic rules returned clean results for the current dataset and model configuration." />}
            </div>
          </GlassCard>

          <GlassCard>
            <PanelHeader eyebrow="Suspicious records" title="Anomaly workspace" subtitle="Every row below is justified by explicit statistical evidence" right={<NeuButton size="sm" onClick={() => setWorkspace("data")}>Inspect in Data Intelligence</NeuButton>} />
            {anomalies.loading ? (
              <div className="p-4"><Loading label="Running Isolation Forest and residual analysis…" /></div>
            ) : (
              <DataTable
                maxHeight={440}
                rows={(anomalies.data?.anomalies ?? []) as unknown as Record<string, unknown>[]}
                columns={[
                  { key: "id", label: "Id", align: "right", render: (r) => <span className="mono text-[var(--text)]">{String(r.id)}</span> },
                  { key: "score", label: "score", align: "right", render: (r) => <span style={{ color: Number(r.score) > 0.8 ? palette.danger : palette.copper }}>{Number(r.score).toFixed(3)}</span> },
                  { key: "category", label: "category", render: (r) => <Badge tone={r.category === "data-entry" ? "danger" : r.category === "model-error" ? "warning" : "neutral"}>{String(r.category)}</Badge> },
                  { key: "price", label: "price", align: "right", render: (r) => (r.price ? fmtUSD(Number(r.price)) : "—") },
                  { key: "neighborhood", label: "area", render: (r) => NEIGHBORHOOD_NAMES[String(r.neighborhood)] ?? String(r.neighborhood ?? "—") },
                  { key: "reasons", label: "evidence", render: (r) => <span className="text-small leading-snug text-[var(--text-muted)]">{(r.reasons as string[]).slice(0, 2).join(" · ")}</span> },
                ]}
              />
            )}
          </GlassCard>
        </div>
      </div>
    </div>
  );
}

export function ExplainableAI() {
  const { draft, setContext, bootstrap, notify, patchDraft, setWorkspace } = useStore();
  const palette = usePalette();
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const importance = useFetch<{ importance: { name: string; value: number; direction?: string }[]; note: string; algorithm: string }>(() => api.get("ml/importance"), [bootstrap?.activeModel?.createdAt]);

  const explain = async () => {
    setBusy(true);
    try {
      setResult(await api.post<PredictionResponse>("ml/explain", { features: draft }));
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    setContext({
      title: "Explainable AI",
      subtitle: "Global importance plus per-property additive attributions.",
      items: [
        { label: "Active model", value: bootstrap?.activeModel?.label ?? "none" },
        { label: "Attribution method", value: result?.explanation.method ?? "—", hint: result?.explanation.note },
        { label: "Baseline property", value: result ? fmtUSD(result.explanation.baselinePrice) : "—", hint: "background-mean feature vector" },
        { label: "This property", value: result ? fmtUSD(result.price) : "—", hint: result ? `interval ${fmtUSD(result.low)} – ${fmtUSD(result.high)}` : undefined },
        { label: "Top driver", value: result?.explanation.positive[0]?.feature ?? "—" },
        { label: "Top suppressor", value: result?.explanation.negative[0]?.feature ?? "—" },
      ],
      notes: [
        "Linear models produce exact additive attributions. Tree ensembles use interventional ablation rescaled to the total deviation — a SHAP-style explanation, not exact TreeSHAP.",
        "Attributions describe the model, not causality: a feature's contribution is not a claim that changing the physical property changes market value by the same amount.",
      ],
      actions: [
        { label: busy ? "Explaining…" : "Explain current property", tone: "accent", onClick: () => void explain() },
        { label: "Open 3D studio", onClick: () => setWorkspace("house") },
      ],
    });
  }, [setContext, result, bootstrap, busy, setWorkspace]);

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Explainable AI</p>
          <h1 className="page-title">Why the model produced this price</h1>
          <p className="page-lede">
            Global feature importance, individual property explanations, positive and negative contributions and interaction analysis.
          </p>
        </div>
        <div className="flex gap-2">
          <NeuButton tone="accent" disabled={busy || !bootstrap?.activeModel} onClick={() => void explain()}>{busy ? "Computing attributions…" : "Explain current property"}</NeuButton>
          <NeuButton onClick={() => setWorkspace("valuation")}>Edit features</NeuButton>
        </div>
      </div>

      <div className="grid gap-4 @5xl:grid-cols-2">
        <GlassCard>
          <PanelHeader eyebrow="Global" title="Feature importance" subtitle={importance.data?.note ?? "Train a model first"} right={importance.data ? <Badge tone="accent">{importance.data.algorithm}</Badge> : undefined} />
          <div className="p-4">
            {importance.data?.importance.length ? (
              <>
                <ContributionBars data={importance.data.importance.slice(0, 18).map((i) => ({ feature: i.name, priceImpact: i.value }))} height={420} />
                <div className="mt-3">
                  <SectionTitle>Direction of influence (linear models)</SectionTitle>
                  <div className="grid gap-1.5">
                    {importance.data.importance.slice(0, 10).map((i) => (
                      <div key={i.name} className="flex items-center gap-2">
                        <span className="w-32 truncate text-small text-[var(--text-muted)]">{i.name}</span>
                        <div className="flex-1"><ProgressBar value={Math.min(1, i.value / Math.max(importance.data!.importance[0].value, 1e-9))} tone={i.direction === "negative" ? "copper" : "accent"} /></div>
                        <span className="mono w-16 text-right text-small text-[var(--text-dim)]">{i.direction ?? "split"}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <EmptyState title="No active model" message="Global importance is derived from the stored model artifact." action={<NeuButton size="sm" tone="accent" onClick={() => setWorkspace("lab")}>Train a model</NeuButton>} />
            )}
          </div>
        </GlassCard>

        <div className="grid content-start gap-4">
          <GlassCard strong>
            <PanelHeader eyebrow="Local" title="Individual property explanation" subtitle={result ? `${result.explanation.method} · ${result.model.label}` : "Awaiting explanation"} />
            <div className="grid gap-4 p-4">
              {result ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <Stat label="Baseline" value={fmtUSD(result.explanation.baselinePrice)} hint="background-mean property" />
                    <Stat label="Predicted" value={fmtUSD(result.price)} tone="accent" />
                    <Stat label="Deviation" value={`${result.price >= result.explanation.baselinePrice ? "+" : ""}${fmtUSD(result.price - result.explanation.baselinePrice)}`} tone={result.price >= result.explanation.baselinePrice ? "success" : "danger"} />
                  </div>
                  <div>
                    <SectionTitle>Positive contributions</SectionTitle>
                    <ContributionBars data={result.explanation.positive.slice(0, 8).map((c) => ({ feature: c.feature, priceImpact: c.priceImpact }))} height={220} />
                  </div>
                  <div>
                    <SectionTitle>Negative contributions</SectionTitle>
                    <ContributionBars data={result.explanation.negative.slice(0, 8).map((c) => ({ feature: c.feature, priceImpact: c.priceImpact }))} height={220} />
                  </div>
                  <p className="text-small leading-relaxed text-[var(--text-dim)]">{result.explanation.note}</p>
                  <div>
                    <SectionTitle>3D linkage</SectionTitle>
                    <div className="grid gap-1.5">
                      {["GrLivArea", "GarageArea", "OverallQual", "OpenPorchSF", "TotalBsmtSF"].map((f) => {
                        const c = [...result.explanation.positive, ...result.explanation.negative].find((x) => x.feature === f || x.feature.startsWith(`${f}_`));
                        return (
                          <button key={f} type="button" onClick={() => { patchDraft({}); setWorkspace("house"); notify(`Opening 3D House Studio — inspect the ${f} component.`, "info"); }} className="glass-sunken flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left hover:border-[var(--accent)]">
                            <span className="mono text-small text-[var(--text-muted)]">{f}</span>
                            <span className="mono text-small" style={{ color: (c?.priceImpact ?? 0) >= 0 ? palette.accent : palette.copper }}>
                              {c ? `${c.priceImpact >= 0 ? "+" : ""}${fmtUSD(c.priceImpact)}` : "—"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-caption leading-relaxed text-[var(--text-dim)]">
                      Selecting a component in the 3D studio reveals the linked feature's contribution. The rendered geometry illustrates the feature;
                      it is not claimed to have physically caused the price.
                    </p>
                  </div>
                </>
              ) : (
                <EmptyState title="No explanation yet" message="Load a property in the Valuation Studio (or use the current draft) and press “Explain current property”." />
              )}
            </div>
          </GlassCard>

          <GlassCard>
            <PanelHeader eyebrow="Comparables" title="Similar historical observations" subtitle="Used as the qualitative sanity check behind every explanation" />
            <div className="grid gap-2 p-4">
              {result?.similar.map((s) => (
                <div key={s.id} className="glass-sunken flex items-center justify-between rounded-xl px-3 py-2">
                  <span className="mono text-small text-[var(--text-dim)]">Id {s.id} · {NEIGHBORHOOD_NAMES[String(s.neighborhood)] ?? s.neighborhood} · d={s.distance.toFixed(2)}</span>
                  <span className="mono text-body font-semibold text-[var(--accent)]">{fmtUSD(s.price ?? 0)}</span>
                </div>
              )) ?? <p className="text-small text-[var(--text-dim)]">Run an explanation to load comparables.</p>}
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}

export function MarketInsights() {
  const { selectedNeighborhood, setSelectedNeighborhood, neighborhoods, setContext, setWorkspace } = useStore();
  const palette = usePalette();
  const insights = useFetch<{
    neighborhood: string | null;
    insights: {
      prices: { count: number; mean: number; median: number; min: number; max: number; p25: number; p75: number };
      priceHistogram: { bin: number; count: number }[];
      byQuality: { buckets: { key: string; count: number; mean: number; median: number }[] };
      byGarageCars: { buckets: { key: string; count: number; mean: number }[] };
      byHouseStyle: { buckets: { key: string; count: number; mean: number }[] };
      byYearDecade: { buckets: { key: string; count: number; mean: number }[] };
      byExterQual: { buckets: { key: string; count: number; mean: number }[] };
      livingAreaBuckets: { bucket: number; count: number; mean: number; median: number }[];
      basementBuckets: { bucket: number; count: number; mean: number; median: number }[];
      renovationImpact: { remodeled: { count: number; mean: number; median: number }; original: { count: number; mean: number; median: number } };
      correlations: { feature: string; correlation: number; n: number }[];
      scatter: { id: number; grLivArea: number; overallQual: number; price: number; neighborhood: string }[];
      predicted: { actual: number; predicted: number }[];
    };
  }>(() => api.get("data/insights", { neighborhood: selectedNeighborhood ?? undefined }), [selectedNeighborhood]);

  const data = insights.data?.insights;

  useEffect(() => {
    setContext({
      title: selectedNeighborhood ? `${NEIGHBORHOOD_NAMES[selectedNeighborhood] ?? selectedNeighborhood} insights` : "Market Insights",
      subtitle: "Historical Ames analytics; selecting a neighbourhood filters every chart on this screen.",
      items: data
        ? [
            { label: "Records", value: fmtNum(data.prices.count) },
            { label: "Median price", value: fmtUSD(data.prices.median) },
            { label: "Mean price", value: fmtUSD(data.prices.mean) },
            { label: "Range", value: `${fmtUSD(data.prices.min)} – ${fmtUSD(data.prices.max)}` },
            { label: "Remodel uplift", value: `${(((data.renovationImpact.remodeled.median || 1) / (data.renovationImpact.original.median || 1) - 1) * 100).toFixed(1)}%`, hint: "median remodelled vs original" },
            { label: "Strongest signal", value: `${data.correlations[0]?.feature ?? "—"} (${(data.correlations[0]?.correlation ?? 0).toFixed(3)})` },
          ]
        : [],
      notes: ["These are historical Ames, Iowa dataset insights (2006–2010 sales) — not live market data, listings or appraisals.", "Charts connect to the geographic explorer: pick a neighbourhood here or on the globe and both stay in sync."],
      actions: [
        { label: selectedNeighborhood ? "Clear filter" : "Open Earth Explorer", tone: "accent", onClick: () => (selectedNeighborhood ? setSelectedNeighborhood(null) : setWorkspace("earth")) },
        { label: "Neighborhood Explorer", onClick: () => setWorkspace("neighborhood") },
      ],
    });
  }, [setContext, data, selectedNeighborhood, setSelectedNeighborhood, setWorkspace]);

  if (insights.loading) return <Loading label="Aggregating historical market analytics…" />;
  if (!data) return <EmptyState title="No data" message="Insights could not be computed." />;

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Market Insights</p>
          <h1 className="page-title">
            {selectedNeighborhood ? `${NEIGHBORHOOD_NAMES[selectedNeighborhood] ?? selectedNeighborhood} — historical analytics` : "Historical Ames housing analytics"}
          </h1>
          <p className="page-lede">
            {fmtNum(data.prices.count)} sales · median {fmtUSD(data.prices.median)} · IQR {fmtUSD(data.prices.p25)} – {fmtUSD(data.prices.p75)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input-neu w-56" value={selectedNeighborhood ?? ""} onChange={(e) => setSelectedNeighborhood(e.target.value || null)}>
            <option value="">All neighbourhoods</option>
            {neighborhoods.map((nb) => (
              <option key={nb.code} value={nb.code}>{nb.name} (n={nb.records})</option>
            ))}
          </select>
          {selectedNeighborhood ? <NeuButton size="sm" onClick={() => setSelectedNeighborhood(null)}>Clear</NeuButton> : null}
        </div>
      </div>

      <DisclosureNote>
        Historical dataset insights only. ESTATIQ AI does not display live market prices, active listings or real-time valuations — every figure here is
        computed from the 2006–2010 Ames, Iowa sales shipped with the Kaggle competition.
      </DisclosureNote>

      <div className="grid gap-4 @5xl:grid-cols-3">
        <GlassCard className="@5xl:col-span-2">
          <PanelHeader eyebrow="Distribution" title="Price versus living area" subtitle="Binned by GrLivArea octile — mean and median per band" />
          <div className="p-4">
            <GroupedBarChart
              data={data.livingAreaBuckets.map((b, i) => ({ band: `band ${i + 1} (n=${b.count})`, mean: b.mean, median: b.median }))}
              xKey="band"
              series={[{ key: "mean", name: "mean" }, { key: "median", name: "median", color: palette.copper }]}
              height={260}
            />
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Quality" title="Price by OverallQual" subtitle="Documented 1–10 material & finish scale" />
          <div className="p-4">
            <PriceLineChart data={data.byQuality.buckets.map((b) => ({ q: `Q${b.key}`, mean: b.mean, median: b.median }))} xKey="q" series={[{ key: "mean", name: "mean" }, { key: "median", name: "median", color: palette.copper }]} height={240} />
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Construction" title="Price by construction decade" subtitle="YearBuilt grouped into decades" />
          <div className="p-4">
            <GroupedBarChart data={data.byYearDecade.buckets.map((b) => ({ decade: b.key, mean: b.mean }))} xKey="decade" series={[{ key: "mean", name: "mean price" }]} height={230} />
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Garage" title="Price by garage capacity" subtitle="GarageCars — including properties without a garage" />
          <div className="p-4">
            <GroupedBarChart data={data.byGarageCars.buckets.map((b) => ({ cars: `${b.key} cars`, mean: b.mean }))} xKey="cars" series={[{ key: "mean", name: "mean price", color: palette.copper }]} height={230} />
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Basement" title="Price by basement size" subtitle="TotalBsmtSF sextiles" />
          <div className="p-4">
            <GroupedBarChart data={data.basementBuckets.map((b, i) => ({ band: `band ${i + 1}`, mean: b.mean, median: b.median }))} xKey="band" series={[{ key: "mean", name: "mean" }, { key: "median", name: "median" }]} height={230} />
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Renovation" title="Remodel impact" subtitle="YearRemodAdd ≠ YearBuilt" />
          <div className="grid gap-3 p-4">
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Remodelled" value={fmtUSD(data.renovationImpact.remodeled.median)} hint={`n=${data.renovationImpact.remodeled.count} · mean ${fmtUSD(data.renovationImpact.remodeled.mean)}`} tone="accent" />
              <Stat label="Original" value={fmtUSD(data.renovationImpact.original.median)} hint={`n=${data.renovationImpact.original.count} · mean ${fmtUSD(data.renovationImpact.original.mean)}`} />
            </div>
            <Sparkline values={[data.renovationImpact.original.median, data.renovationImpact.remodeled.median]} color={palette.accent} />
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Exterior" title="Price by exterior quality" subtitle="Documented ordinal scale (Po → Ex)" />
          <div className="p-4">
            <GroupedBarChart data={data.byExterQual.buckets.map((b) => ({ q: b.key, mean: b.mean }))} xKey="q" series={[{ key: "mean", name: "mean price" }]} height={200} />
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Style" title="Price by house style" subtitle="HouseStyle categories present in the data" />
          <div className="p-4">
            <GroupedBarChart data={data.byHouseStyle.buckets.map((b) => ({ houseStyle: b.key, mean: b.mean }))} xKey="houseStyle" series={[{ key: "mean", name: "mean price", color: palette.copper }]} height={200} />
          </div>
        </GlassCard>

        <GlassCard className="@5xl:col-span-2">
          <PanelHeader eyebrow="Geography" title="Neighbourhood median prices" subtitle="Click a bar row in the Neighborhood Explorer to filter this screen" />
          <div className="p-4">
            <HeatStrip values={neighborhoods.map((n) => n.median)} labels={neighborhoods.map((n) => n.code)} />
            <div className="mt-3">
              <GroupedBarChart data={neighborhoods.slice(0, 12).map((n) => ({ name: n.code, median: n.median, mean: n.mean }))} xKey="name" series={[{ key: "median", name: "median" }, { key: "mean", name: "mean", color: palette.copper }]} height={220} />
            </div>
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Model fit" title="Actual vs predicted" subtitle="Out-of-fold predictions of the active model" />
          <div className="p-4">
            {data.predicted.length ? <ActualVsPredicted data={data.predicted} height={220} /> : <EmptyState title="No active model" message="Train a model to overlay predictions on historical sales." />}
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Correlations" title="Linear signal strength" subtitle="Pearson r against log1p(SalePrice)" />
          <div className="grid gap-1.5 p-4">
            {data.correlations.map((c) => (
              <div key={c.feature} className="flex items-center gap-2">
                <span className="w-28 truncate text-small text-[var(--text-muted)]">{c.feature}</span>
                <div className="flex-1"><ProgressBar value={Math.abs(c.correlation)} tone={c.correlation >= 0 ? "accent" : "copper"} /></div>
                <span className="mono w-12 text-right text-small text-[var(--text)]">{c.correlation.toFixed(3)}</span>
              </div>
            ))}
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Price bands" title="Sale price histogram" subtitle={selectedNeighborhood ? "Filtered to the selected neighbourhood" : "All training records"} />
          <div className="p-4">
            <HistogramChart data={data.priceHistogram} xFormatter={(v) => `$${Math.round(v / 1000)}k`} height={220} />
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Scatter table" title="Living area vs price sample" subtitle={`${fmtNum(data.scatter.length)} sampled records — sortable evidence behind the charts`} />
          <DataTable
            maxHeight={240}
            rows={data.scatter as unknown as Record<string, unknown>[]}
            columns={[
              { key: "id", label: "Id", align: "right" },
              { key: "grLivArea", label: "GrLivArea", align: "right", render: (r) => fmtNum(Number(r.grLivArea)) },
              { key: "overallQual", label: "qual", align: "right" },
              { key: "price", label: "price", align: "right", render: (r) => <span className="text-[var(--accent)]">{fmtUSD(Number(r.price))}</span> },
              { key: "neighborhood", label: "area", render: (r) => NEIGHBORHOOD_NAMES[String(r.neighborhood)] ?? String(r.neighborhood) },
            ]}
          />
        </GlassCard>
      </div>
    </div>
  );
}

export { fmtRmsle };
