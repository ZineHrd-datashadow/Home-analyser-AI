"use client";

/**
 * Command Center — executive dashboard. Every figure is computed from the real
 * Ames records, the stored experiments and the active model artifact.
 */
import { useEffect, useMemo } from "react";
import { useStore } from "@/lib/store";
import { api, fmtDate, fmtNum, fmtRmsle, fmtUSD } from "@/lib/api";
import { Badge, DisclosureNote, EmptyState, GlassCard, Loading, NeuButton, PanelHeader, ProgressBar, SectionTitle, Stat, useFetch } from "@/components/ui";
import { ActualVsPredicted, ContributionBars, GroupedBarChart, HistogramChart, RadialGauge, Sparkline, usePalette } from "@/components/charts";
import type { Bootstrap, ExperimentRow, Finding, Metrics } from "@/lib/api";

interface InsightsResponse {
  neighborhood: string | null;
  insights: {
    prices: { count: number; mean: number; median: number; min: number; max: number; p25: number; p75: number; std: number };
    priceHistogram: { bin: number; count: number }[];
    byNeighborhood: { code: string; name: string; records: number; median: number; mean: number }[];
    byQuality: { label: string; buckets: { key: string; count: number; mean: number; median: number }[] };
    correlations: { feature: string; correlation: number; n: number }[];
    predicted: { actual: number; predicted: number; id: number; neighborhood: string }[];
    residualHistogram: { bin: string; count: number }[];
    renovationImpact: { remodeled: { count: number; mean: number; median: number }; original: { count: number; mean: number; median: number } };
  };
}

export function CommandCenter() {
  const { bootstrap, setContext, setWorkspace, selectedNeighborhood } = useStore();
  const palette = usePalette();

  const insights = useFetch<InsightsResponse>(() => api.get<InsightsResponse>("data/insights", { neighborhood: selectedNeighborhood }), [selectedNeighborhood]);
  const profile = useFetch<{ summary: { rows: number; columns: number; missingCells: number; missingPct: number; numericColumns: number; categoricalColumns: number; constantColumns: string[] } }>(
    () => api.get("data/profile"),
    [],
  );
  const experiments = useFetch<{ experiments: ExperimentRow[] }>(() => api.get("experiments".startsWith("/") ? "ml/experiments" : "ml/experiments"), []);
  const importance = useFetch<{ importance: { name: string; value: number }[]; note: string }>(() => api.get("ml/importance"), [bootstrap?.activeModel?.createdAt]);
  const health = useFetch<{ health: { score: number; grade: string; counts: Record<string, number> }; findings: Finding[] }>(() => api.get("data/diagnostics"), [bootstrap?.activeModel?.createdAt]);

  const bestExperiment = useMemo(() => {
    const rows = experiments.data?.experiments ?? [];
    const scored = rows
      .map((e) => ({ ...e, rmsle: Number((e.metrics as { rmsle?: number })?.rmsle) }))
      .filter((e) => Number.isFinite(e.rmsle) && e.status === "completed");
    return scored.length ? scored.reduce((a, b) => (a.rmsle <= b.rmsle ? a : b)) : null;
  }, [experiments.data]);

  const lastTraining = experiments.data?.experiments?.[0] ?? null;
  const activeModel = bootstrap?.activeModel ?? null;
  const data = insights.data?.insights;

  useEffect(() => {
    setContext({
      title: "Executive summary",
      subtitle: "Live readings from the active workspace: dataset health, model quality and synchronization state.",
      items: [
        { label: "Dataset", value: bootstrap?.dataset.name ?? "—", hint: `${fmtNum(bootstrap?.dataset.rows ?? 0)} training records · ${fmtNum(bootstrap?.dataset.testRows ?? 0)} test records` },
        { label: "Active model", value: activeModel?.label ?? "none trained", hint: activeModel ? `RMSLE ${fmtRmsle(activeModel.rmsle)} · R²(log) ${activeModel.r2.toFixed(3)}` : "Train a model in the Model Laboratory" },
        { label: "Dataset health", value: health.data ? `${health.data.health.score}/100 (${health.data.health.grade})` : "computing…", hint: health.data ? `${health.data.findings.length} findings stored` : undefined },
        { label: "Experiments", value: fmtNum(experiments.data?.experiments.length ?? 0), hint: lastTraining ? `last: ${lastTraining.name}` : undefined },
        { label: "Cloud", value: bootstrap?.signedIn ? "synchronized account" : "local-first (offline capable)", hint: "Push local experiments from the Cloud Workspace" },
      ],
      notes: [
        "All statistics on this dashboard are computed from the bundled Kaggle Ames Housing records (1,460 train / 1,459 test). Nothing is simulated or estimated.",
        activeModel
          ? `Prediction intervals are empirical out-of-fold residual quantiles — calibrated on real cross-validation residuals, not assumed Gaussian.`
          : "No model is active yet: the Command Center shows dataset intelligence only.",
      ],
      actions: [
        { label: "Open Model Laboratory", tone: "accent", onClick: () => setWorkspace("lab") },
        { label: "Run diagnostics", onClick: () => setWorkspace("diagnostics") },
      ],
    });
  }, [setContext, bootstrap, activeModel, health.data, experiments.data, lastTraining, setWorkspace]);

  const summary = profile.data?.summary;

  const analysis = useMemo(() => {
    if (!data || !summary) return null;
    const top = data.correlations[0];
    const nb = [...data.byNeighborhood].sort((a, b) => b.median - a.median);
    const parts: string[] = [];
    parts.push(
      `The workspace holds ${fmtNum(summary.rows)} training sales with ${fmtNum(summary.columns)} columns (${summary.numericColumns} numeric, ${summary.categoricalColumns} categorical) and ${fmtNum(summary.missingCells)} missing cells (${summary.missingPct.toFixed(2)}% of the matrix).`,
    );
    parts.push(
      `Sale price spans ${fmtUSD(data.prices.min)} – ${fmtUSD(data.prices.max)} with a median of ${fmtUSD(data.prices.median)} and an interquartile range of ${fmtUSD(data.prices.p25)} – ${fmtUSD(data.prices.p75)}, a right-skewed distribution that is why the platform models log1p(SalePrice).`,
    );
    if (top) parts.push(`${top.feature} is the strongest single linear signal (r = ${top.correlation.toFixed(3)} against log price over ${fmtNum(top.n)} records).`);
    if (nb.length > 1) parts.push(`${nb[0].name} is the most expensive neighbourhood (median ${fmtUSD(nb[0].median)}, n=${nb[0].records}) while ${nb[nb.length - 1].name} is the least (median ${fmtUSD(nb[nb.length - 1].median)}).`);
    if (activeModel) parts.push(`The active ${activeModel.label} reaches RMSLE ${fmtRmsle(activeModel.rmsle)} under 5-fold cross-validation with preprocessing fitted inside every fold.`);
    if (bestExperiment && activeModel && bestExperiment.rmsle < activeModel.rmsle) parts.push(`A better configuration exists in history (${bestExperiment.name}, RMSLE ${fmtRmsle(bestExperiment.rmsle)}) — restore it from the Experiment Center.`);
    return parts;
  }, [data, summary, activeModel, bestExperiment]);

  if (!bootstrap) return <Loading label="Loading workspace…" />;

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Command Center</p>
          <h1 className="page-title">Global real estate intelligence</h1>
          <p className="page-lede">
            Ames, Iowa housing sales 2006–2010 · {bootstrap.dataset.origin}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <NeuButton tone="accent" onClick={() => setWorkspace("valuation")}>
            Valuate a property
          </NeuButton>
          <NeuButton onClick={() => setWorkspace("earth")}>Open Earth Explorer</NeuButton>
          <NeuButton onClick={() => setWorkspace("kaggle")}>Kaggle Studio</NeuButton>
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="Records" value={fmtNum(summary?.rows ?? bootstrap.dataset.rows)} hint={`${fmtNum(bootstrap.dataset.testRows)} unlabeled test rows`} />
        <Stat label="Features" value={fmtNum(summary?.columns ?? bootstrap.dataset.columns)} hint={`${summary?.numericColumns ?? "—"} numeric · ${summary?.categoricalColumns ?? "—"} categorical`} />
        <Stat label="Missing values" value={fmtNum(summary?.missingCells ?? 0)} tone={(summary?.missingPct ?? 0) > 8 ? "copper" : "default"} hint={`${(summary?.missingPct ?? 0).toFixed(2)}% of all cells`} />
        <Stat label="Best RMSLE" value={fmtRmsle(bestExperiment?.rmsle ?? activeModel?.rmsle)} tone="accent" hint={bestExperiment ? bestExperiment.name : "no experiments yet"} />
        <Stat label="Experiments" value={fmtNum(experiments.data?.experiments.length ?? 0)} hint={lastTraining ? `last ${fmtDate(lastTraining.createdAt)}` : "none recorded"} />
      </div>

      <div className="grid gap-4 @5xl:grid-cols-3">
        <GlassCard className="@5xl:col-span-2">
          <PanelHeader
            eyebrow="Model quality"
            title="Actual versus predicted sale price"
            subtitle={activeModel ? `${activeModel.label} · out-of-fold predictions on a 300-record sample · dashed line = perfect prediction` : "Train a model to populate this view"}
            right={activeModel ? <Badge tone="accent">RMSLE {fmtRmsle(activeModel.rmsle)}</Badge> : <Badge tone="warning">no active model</Badge>}
          />
          <div className="p-4">
            {data?.predicted.length ? (
              <ActualVsPredicted data={data.predicted} height={300} />
            ) : (
              <EmptyState title="No predictions yet" message="Train any model in the Model Laboratory; the Command Center will immediately show out-of-fold accuracy." action={<NeuButton tone="accent" size="sm" onClick={() => setWorkspace("lab")}>Go to Model Laboratory</NeuButton>} />
            )}
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Data health" title="Dataset health index" subtitle="Weighted penalty over critical / high / medium / low findings" />
          <div className="flex flex-col gap-4 p-4">
            {health.loading ? <Loading label="Running diagnostic rules…" /> : health.data ? (
              <>
                <RadialGauge value={health.data.health.score} label="health" tone={health.data.health.score >= 78 ? "accent" : health.data.health.score >= 55 ? "copper" : "danger"} sublabel={`Grade ${health.data.health.grade} · ${health.data.findings.length} findings`} />
                <div className="grid gap-2">
                  {(["critical", "high", "medium", "low", "info"] as const).map((sev) => (
                    <div key={sev} className="flex items-center gap-3">
                      <span className={`w-16 text-small uppercase tracking-wide sev-${sev}`}>{sev}</span>
                      <div className="flex-1">
                        <ProgressBar value={(health.data!.health.counts[sev] ?? 0) / Math.max(health.data!.findings.length, 1)} tone={sev === "critical" || sev === "high" ? "danger" : "accent"} />
                      </div>
                      <span className="mono w-6 text-right text-small text-[var(--text-muted)]">{health.data!.health.counts[sev] ?? 0}</span>
                    </div>
                  ))}
                </div>
                <NeuButton size="sm" onClick={() => setWorkspace("diagnostics")}>
                  Inspect findings & repairs
                </NeuButton>
              </>
            ) : null}
          </div>
        </GlassCard>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-2">
        <GlassCard>
          <PanelHeader eyebrow="Distribution" title="Sale price histogram" subtitle="All training records with a positive SalePrice" />
          <div className="p-4">
            {data ? <HistogramChart data={data.priceHistogram} xFormatter={(v) => `$${Math.round(v / 1000)}k`} height={230} /> : <Loading />}
            {data ? (
              <div className="mt-2 grid grid-cols-4 gap-2 text-center">
                {[
                  { l: "min", v: data.prices.min },
                  { l: "p25", v: data.prices.p25 },
                  { l: "median", v: data.prices.median },
                  { l: "max", v: data.prices.max },
                ].map((s) => (
                  <div key={s.l} className="glass-sunken rounded-lg px-2 py-1.5">
                    <p className="eyebrow">{s.l}</p>
                    <p className="mono text-body text-[var(--text)]">{fmtUSD(s.v)}</p>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Explainability" title="Feature importance" subtitle={importance.data?.note ?? "Train a model to compute importance"} right={<NeuButton size="sm" onClick={() => setWorkspace("xai")}>Open XAI</NeuButton>} />
          <div className="p-4">
            {importance.data?.importance.length ? (
              <ContributionBars data={importance.data.importance.slice(0, 14).map((i) => ({ feature: i.name, priceImpact: i.value }))} height={300} />
            ) : (
              <EmptyState title="No active model" message="Feature importance is derived from the active model artifact (coefficients for linear models, gain-weighted splits for ensembles)." />
            )}
          </div>
        </GlassCard>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-3">
        <GlassCard className="@4xl:col-span-2">
          <PanelHeader eyebrow="Geography" title="Neighbourhood comparison" subtitle="Median historical SalePrice by Ames neighbourhood (statistical regions only — no per-property coordinates exist in the dataset)" right={<NeuButton size="sm" onClick={() => setWorkspace("neighborhood")}>Explorer</NeuButton>} />
          <div className="p-4">
            {data ? (
              <GroupedBarChart
                data={data.byNeighborhood.slice(0, 14).map((n) => ({ name: n.name, median: n.median, mean: n.mean }))}
                xKey="name"
                series={[{ key: "median", name: "median", color: palette.accent }, { key: "mean", name: "mean", color: palette.copper }]}
                height={300}
              />
            ) : (
              <Loading />
            )}
          </div>
        </GlassCard>

        <div className="grid gap-4">
          <GlassCard>
            <PanelHeader eyebrow="Residuals" title="Residual distribution" subtitle="log-space residuals of the active model" />
            <div className="p-4">{data?.residualHistogram.length ? <HistogramChart data={data.residualHistogram} color={palette.copper} height={170} /> : <EmptyState title="No model" message="Residuals appear once a model is active." />}</div>
          </GlassCard>
          <GlassCard>
            <PanelHeader eyebrow="Signal" title="Correlation with log price" />
            <div className="grid gap-2 p-4">
              {data?.correlations.slice(0, 6).map((c) => (
                <div key={c.feature} className="flex items-center gap-3">
                  <span className="w-28 truncate text-small text-[var(--text-muted)]">{c.feature}</span>
                  <div className="flex-1">
                    <ProgressBar value={Math.abs(c.correlation)} tone={c.correlation >= 0 ? "accent" : "copper"} />
                  </div>
                  <span className="mono w-12 text-right text-small text-[var(--text)]">{c.correlation.toFixed(3)}</span>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      </div>

      <GlassCard>
        <PanelHeader eyebrow="Intelligent analysis" title="Automated workspace reading" subtitle="Generated from the computed statistics above — no canned narrative" />
        <div className="grid gap-3 p-4">
          {analysis?.map((line, i) => (
            <p key={i} className="text-body leading-relaxed text-[var(--text-muted)]">
              <span className="mr-2 text-[var(--accent)]">◆</span>
              {line}
            </p>
          )) ?? <Loading />}
          {activeModel ? (
            <div className="glass-sunken mt-1 rounded-xl p-3">
              <SectionTitle>Active model metrics</SectionTitle>
              <div className="grid gap-3 @xl:grid-cols-4">
                {(["rmsle", "maeLog", "r2Log", "cvStd"] as const).map((k) => (
                  <div key={k}>
                    <p className="eyebrow">{k}</p>
                    <p className="mono text-lead text-[var(--text)]">{(activeModel as unknown as Record<string, number>)[k]?.toFixed?.(4) ?? "—"}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3">
                <p className="eyebrow mb-1">Fold stability</p>
                <Sparkline values={(activeModel as unknown as { foldScores?: number[] }).foldScores ?? [0, 0]} color={palette.accent} />
              </div>
            </div>
          ) : null}
          <DisclosureNote>
            Historical Ames dataset insights only — this platform does not display live market prices, listings or real-time valuations. Generated 3D
            architecture and illustrative neighbourhood placement are labelled as approximations wherever they appear.
          </DisclosureNote>
        </div>
      </GlassCard>
    </div>
  );
}

export type { Bootstrap, Metrics };
