"use client";

/**
 * Model Laboratory · Experiment Center · Kaggle Studio.
 *
 * All metrics are produced by the native modelling pipeline: k-fold
 * cross-validation with preprocessing fitted inside each fold, RMSLE as the
 * primary Kaggle metric, plus MAE, R², timings and fold variability.
 */
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { api, downloadText, fmtDate, fmtNum, fmtRmsle, fmtUSD } from "@/lib/api";
import { ENGINEERED_FEATURES } from "@/lib/ames/meta";
import type { CompareRow, EngineeredFeatureInfo, ExperimentRow, Metrics, ModelPreset } from "@/lib/api";
import { Badge, DataTable, DisclosureNote, EmptyState, Field, GlassCard, Loading, NeuButton, PanelHeader, ProgressBar, SectionTitle, Stat, Toggle, useFetch } from "@/components/ui";
import { GroupedBarChart, PriceLineChart, Sparkline, usePalette } from "@/components/charts";
import type { Finding } from "@/lib/api";

interface PresetsResponse {
  presets: ModelPreset[];
  engineered: EngineeredFeatureInfo[];
}

interface TrainResponse {
  metrics: Metrics;
  importances: { name: string; value: number; direction?: string }[];
  foldScores: number[];
  residualQuantiles: number[];
  intervalCoverage: number;
  diagnostics: Finding[];
  modelId: string;
  featureNames: number;
}

export function ModelLaboratory() {
  const { bootstrap, refreshBootstrap, setContext, notify, setWorkspace } = useStore();
  const palette = usePalette();
  const presets = useFetch<PresetsResponse>(() => api.get("ml/presets"), []);
  const [selected, setSelected] = useState<string[]>(["ridge", "gb", "rf"]);
  const [single, setSingle] = useState("ridge");
  const [folds, setFolds] = useState(5);
  const [featureSet, setFeatureSet] = useState<"core" | "all">("all");
  const [engineered, setEngineered] = useState<string[]>(ENGINEERED_FEATURES.filter((f) => f.enabledByDefault).map((f) => f.key));
  const [compare, setCompare] = useState<CompareRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [trainResult, setTrainResult] = useState<TrainResponse | null>(null);
  const [optimizeResult, setOptimizeResult] = useState<{ algorithm: string; trials: { number: number; params: Record<string, unknown>; rmsle: number; durationMs: number; stage: string; pruned: boolean }[]; best: { params: Record<string, unknown>; rmsle: number }; baselineRmsle: number; improvementPct: number; searchMs: number } | null>(null);
  const [trials, setTrials] = useState(10);
  const [impact, setImpact] = useState<{ algorithm: string; baselineRmsle: number; rows: { feature?: string; configuration: string; rmsle: number; delta: number; formula?: string; rationale?: string }[] } | null>(null);
  const [ensembleMode, setEnsembleMode] = useState<"blend" | "stack">("blend");

  useEffect(() => {
    setContext({
      title: "Model configuration",
      subtitle: "Consistent cross-validation across every algorithm; preprocessing is always fitted inside the fold.",
      items: [
        { label: "Active model", value: bootstrap?.activeModel?.label ?? "none", hint: bootstrap?.activeModel ? `RMSLE ${fmtRmsle(bootstrap.activeModel.rmsle)}` : undefined },
        { label: "Validation", value: `${folds}-fold CV`, hint: `feature set: ${featureSet}` },
        { label: "Design matrix", value: compare ? `${fmtNum(compare.length)} algorithms compared` : "not measured yet", hint: `${engineered.length} engineered features enabled` },
        { label: "Primary metric", value: "RMSLE", hint: "RMSE(log1p(y_true), log1p(y_pred))" },
        { label: "Secondary", value: "MAE · R²(log) · timings", hint: "training, inference and fold variability" },
      ],
      notes: [
        "All model training and inference run in the Python FastAPI backend using scikit-learn. No external inference service is called; saved model artifacts are persisted in PostgreSQL.",
        "Data leakage is prevented structurally: imputation medians, log-transform decisions, standardization statistics and one-hot vocabularies are all fitted on the training part of each fold only.",
      ],
      actions: [
        { label: "Compare selected models", tone: "accent", onClick: () => void runCompare() },
        { label: "Train & activate", onClick: () => void runTrain(single) },
        { label: "Experiment history", onClick: () => setWorkspace("experiments") },
      ],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setContext, bootstrap, folds, featureSet, engineered, compare, single]);

  const runCompare = async () => {
    if (!selected.length) return notify("Select at least one algorithm.", "error");
    setBusy("compare");
    try {
      const res = await api.post<{ results: CompareRow[]; metric: string }>("ml/compare", { algorithms: selected, folds, featureSet, engineered });
      setCompare(res.results);
      notify(`Compared ${res.results.length} models · best RMSLE ${fmtRmsle(res.results[0]?.rmsle)}`, "success");
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const runTrain = async (algorithm: string) => {
    setBusy(algorithm);
    try {
      const res = await api.post<TrainResponse>("ml/train", { algorithm, folds, featureSet, engineered, params: optimizeResult?.algorithm === algorithm ? optimizeResult.best.params : {} });
      setTrainResult(res);
      setSingle(algorithm);
      await refreshBootstrap();
      notify(`${res.metrics.algorithm} trained & activated · RMSLE ${fmtRmsle(res.metrics.rmsle)} in ${(res.metrics.trainMs / 1000).toFixed(1)}s`, "success");
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const runOptimize = async () => {
    setBusy("optimize");
    try {
      const res = await api.post<NonNullable<typeof optimizeResult>>("ml/optimize", { algorithm: single, trials, featureSet, engineered });
      setOptimizeResult(res);
      notify(`Search finished: best RMSLE ${fmtRmsle(res.best.rmsle)} (${res.improvementPct >= 0 ? "+" : ""}${res.improvementPct.toFixed(2)}% vs defaults)`, "success");
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const runImpact = async () => {
    setBusy("impact");
    try {
      const res = await api.post<NonNullable<typeof impact>>("ml/engineered-impact", { algorithm: single, featureSet, folds });
      setImpact(res);
      notify("Feature-engineering impact measured for every candidate feature.", "success");
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const runEnsemble = async () => {
    setBusy("ensemble");
    try {
      const members = compare?.slice(0, 3).map((c) => c.algorithm) ?? ["ridge", "gb", "rf"];
      const res = await api.post<TrainResponse & { weights: unknown }>("ml/ensemble", { mode: ensembleMode, members, folds, featureSet, engineered });
      setTrainResult(res);
      await refreshBootstrap();
      notify(`${ensembleMode === "blend" ? "Weighted blend" : "Stacked ensemble"} activated · RMSLE ${fmtRmsle(res.metrics.rmsle)}`, "success");
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const allPresets = presets.data?.presets ?? [];

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Model Laboratory</p>
          <h1 className="page-title">Training, validation & tuning</h1>
          <p className="page-lede">
            {fmtNum(allPresets.length)} algorithms · {folds}-fold cross-validation · RMSLE primary metric · feature engineering measured, never assumed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-small text-[var(--text-muted)]">
            folds
            <input type="number" min={2} max={10} value={folds} onChange={(e) => setFolds(Math.max(2, Math.min(10, Number(e.target.value))))} className="input-neu w-16 py-1" />
          </label>
          <NeuButton size="sm" active={featureSet === "all"} onClick={() => setFeatureSet("all")}>
            All columns
          </NeuButton>
          <NeuButton size="sm" active={featureSet === "core"} onClick={() => setFeatureSet("core")}>
            Core columns
          </NeuButton>
          <NeuButton tone="accent" size="lg" disabled={busy !== null} onClick={() => void runCompare()}>
            {busy === "compare" ? "Training…" : "Compare models"}
          </NeuButton>
        </div>
      </div>

      <div className="grid gap-4 @5xl:grid-cols-[1fr_360px]">
        <div className="grid content-start gap-4">
          <GlassCard>
            <PanelHeader eyebrow="Algorithm registry" title="Select models to compare" subtitle="Each model is validated with the same folds, features and preprocessing strategy" />
            <div className="grid gap-2 p-4 @xl:grid-cols-2">
              {allPresets.map((p) => {
                const isEnsemble = p.family === "ensemble" && (p.id === "blend" || p.id === "stack");
                const checked = selected.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isEnsemble}
                    onClick={() => setSelected((s) => (checked ? s.filter((x) => x !== p.id) : [...s, p.id]))}
                    className={`glass-sunken rounded-xl px-3 py-2.5 text-left transition-all ${checked ? "border-[var(--accent)]" : ""} ${isEnsemble ? "opacity-50" : "hover:border-[var(--border-strong)]"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-ui font-semibold text-[var(--text)]">{p.label}</p>
                      <Badge tone={checked ? "accent" : "neutral"}>{p.family}</Badge>
                    </div>
                    <p className="mt-1 text-small leading-snug text-[var(--text-dim)]">{p.description}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <span className="eyebrow">cost</span>
                      <div className="flex-1">
                        <ProgressBar value={p.cost / 12} tone={p.cost > 8 ? "copper" : "accent"} />
                      </div>
                      <NeuButton
                        size="sm"
                        tone={single === p.id ? "accent" : "neutral"}
                        onClick={() => {
                          setSingle(p.id);
                          void runTrain(p.id);
                        }}
                      >
                        {busy === p.id ? "…" : "train"}
                      </NeuButton>
                    </div>
                  </button>
                );
              })}
              {presets.loading ? <Loading label="Loading registry…" /> : null}
            </div>
          </GlassCard>

          <GlassCard>
            <PanelHeader eyebrow="Comparison" title="Cross-validated performance" subtitle="Sorted by RMSLE — lower is better. Timings measured on this machine." right={compare ? <Badge tone="accent">best: {compare[0]?.label}</Badge> : undefined} />
            {compare ? (
              <div className="p-4">
                <GroupedBarChart
                  data={compare.map((c) => ({ name: c.label, RMSLE: Number((c.rmsle ?? 0).toFixed(4)) }))}
                  xKey="name"
                  series={[{ key: "RMSLE", name: "RMSLE" }]}
                  money={false}
                  height={240}
                />
                <div className="mt-4">
                  <DataTable
                    maxHeight={320}
                    rows={compare as unknown as Record<string, unknown>[]}
                    columns={[
                      { key: "label", label: "model", render: (r) => <span className="text-[var(--text)]">{String(r.label)}</span> },
                      { key: "rmsle", label: "RMSLE", align: "right", render: (r) => <span className={r.rmsle === compare[0]?.rmsle ? "text-[var(--accent)] font-semibold" : ""}>{fmtRmsle(r.rmsle as number | null)}</span> },
                      { key: "cvStd", label: "fold σ", align: "right", render: (r) => Number(r.cvStd).toFixed(4) },
                      { key: "durationMs", label: "train", align: "right", render: (r) => `${(Number(r.durationMs) / 1000).toFixed(1)}s` },
                      { key: "family", label: "family", render: (r) => String(r.family) },
                      { key: "status", label: "status", render: (r) => <span className={String(r.status) === "completed" ? "text-[var(--success)]" : "text-[var(--danger)]"}>{String(r.status)}</span> },
                      { key: "act", label: "", render: (r) => <NeuButton size="sm" onClick={() => void runTrain(String(r.algorithm))}>activate</NeuButton> },
                    ]}
                  />
                </div>
              </div>
            ) : (
              <div className="p-4">
                <EmptyState title="No comparison yet" message="Select algorithms above and press “Compare models”. Every run is stored as an experiment with its parameters, features and fold scores." action={<NeuButton tone="accent" size="sm" disabled={busy !== null} onClick={() => void runCompare()}>Run comparison</NeuButton>} />
              </div>
            )}
          </GlassCard>

          {trainResult ? (
            <GlassCard>
              <PanelHeader eyebrow="Active artifact" title={`${trainResult.metrics.algorithm} — ${fmtRmsle(trainResult.metrics.rmsle)} RMSLE`} subtitle={`${fmtNum(trainResult.metrics.nFeatures)} design features · ${fmtNum(trainResult.metrics.nRows)} rows · trained in ${(trainResult.metrics.trainMs / 1000).toFixed(1)}s`} />
              <div className="grid gap-4 p-4 @4xl:grid-cols-2">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="RMSLE" value={fmtRmsle(trainResult.metrics.rmsle)} tone="accent" />
                  <Stat label="R² (log)" value={trainResult.metrics.r2Log.toFixed(4)} />
                  <Stat label="MAE (price)" value={fmtUSD(trainResult.metrics.maePrice)} />
                  <Stat label="RMSE (price)" value={fmtUSD(trainResult.metrics.rmsePrice)} tone="copper" />
                  <Stat label="Fold σ" value={trainResult.metrics.cvStd.toFixed(4)} hint="cross-validation variability" />
                  <Stat label="Inference" value={`${(trainResult.metrics.inferMsPerRow * 1000).toFixed(0)} µs/row`} />
                </div>
                <div>
                  <SectionTitle>Fold scores</SectionTitle>
                  <PriceLineChart data={trainResult.foldScores.map((f, i) => ({ fold: `fold ${i + 1}`, RMSLE: Number(f.toFixed(4)) }))} xKey="fold" series={[{ key: "RMSLE", name: "RMSLE" }]} money={false} height={150} />
                  <div className="mt-3 grid gap-1.5">
                    <p className="eyebrow">Interval calibration</p>
                    <p className="text-small text-[var(--text-muted)]">
                      Residual quantiles (log space): {trainResult.residualQuantiles.map((q) => q.toFixed(3)).join(" · ")} → measured 90% coverage{" "}
                      <span className="mono text-[var(--accent)]">{(trainResult.intervalCoverage * 100).toFixed(1)}%</span>
                    </p>
                  </div>
                  {trainResult.diagnostics.length ? (
                    <div className="mt-3 grid gap-1.5">
                      <p className="eyebrow">Model diagnostics</p>
                      {trainResult.diagnostics.map((f) => (
                        <p key={f.id} className={`text-small sev-${f.severity}`}>
                          ● {f.title}
                        </p>
                      ))}
                      <NeuButton size="sm" onClick={() => setWorkspace("diagnostics")}>Open AI Diagnostics</NeuButton>
                    </div>
                  ) : null}
                </div>
              </div>
            </GlassCard>
          ) : null}

          <GlassCard>
            <PanelHeader eyebrow="Hyperparameters" title="Optuna-style search with median pruning" subtitle="3-fold screening pass, then full 5-fold validation on the surviving half" right={<NeuButton size="sm" tone="accent" disabled={busy !== null} onClick={() => void runOptimize()}>{busy === "optimize" ? "Searching…" : `Search ${trials} trials`}</NeuButton>} />
            <div className="grid gap-3 p-4">
              <div className="flex flex-wrap items-end gap-3">
                <Field label="algorithm">
                  <select className="input-neu w-52" value={single} onChange={(e) => setSingle(e.target.value)}>
                    {allPresets.filter((p) => p.family !== "ensemble" || p.id === "rf" || p.id === "et").map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="trials">
                  <input type="number" min={4} max={30} className="input-neu w-24" value={trials} onChange={(e) => setTrials(Math.max(4, Math.min(30, Number(e.target.value))))} />
                </Field>
              </div>
              {optimizeResult ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <Stat label="Baseline" value={fmtRmsle(optimizeResult.baselineRmsle)} />
                    <Stat label="Best" value={fmtRmsle(optimizeResult.best.rmsle)} tone="accent" />
                    <Stat label="Improvement" value={`${optimizeResult.improvementPct.toFixed(2)}%`} tone={optimizeResult.improvementPct >= 0 ? "success" : "danger"} hint={`${(optimizeResult.searchMs / 1000).toFixed(1)}s search`} />
                  </div>
                  <Sparkline values={optimizeResult.trials.map((t) => t.rmsle)} color={palette.copper} />
                  <DataTable
                    maxHeight={220}
                    rows={optimizeResult.trials as unknown as Record<string, unknown>[]}
                    columns={[
                      { key: "number", label: "#", align: "right" },
                      { key: "rmsle", label: "RMSLE", align: "right", render: (r) => fmtRmsle(Number(r.rmsle)) },
                      { key: "stage", label: "stage", render: (r) => String(r.stage) },
                      { key: "pruned", label: "pruned", render: (r) => (r.pruned ? <span className="text-[var(--danger)]">yes</span> : "no") },
                      { key: "params", label: "parameters", render: (r) => <span className="mono text-caption">{JSON.stringify(r.params)}</span> },
                    ]}
                  />
                  <NeuButton tone="accent" size="sm" disabled={busy !== null} onClick={() => void runTrain(optimizeResult.algorithm)}>
                    Train best configuration & activate
                  </NeuButton>
                </>
              ) : (
                <p className="text-small text-[var(--text-muted)]">No search executed yet. Trials are seeded, so a search is exactly reproducible and recorded as an experiment.</p>
              )}
            </div>
          </GlassCard>
        </div>

        <div className="grid content-start gap-4">
          <GlassCard>
            <PanelHeader eyebrow="Feature engineering" title="Automated candidates" subtitle="Each feature is measured before it earns a place in the design matrix" right={<NeuButton size="sm" disabled={busy !== null} onClick={() => void runImpact()}>{busy === "impact" ? "Measuring…" : "Measure impact"}</NeuButton>} />
            <div className="grid gap-2 p-4">
              {ENGINEERED_FEATURES.map((f) => {
                const enabled = engineered.includes(f.key);
                const measured = impact?.rows.find((r) => r.feature === f.key);
                return (
                  <div key={f.key} className={`glass-sunken rounded-xl px-3 py-2 ${enabled ? "border-[var(--accent)]" : ""}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="mono text-body font-semibold text-[var(--text)]">{f.key}</p>
                      <Toggle checked={enabled} onChange={(v) => setEngineered((e) => (v ? [...e, f.key] : e.filter((x) => x !== f.key)))} />
                    </div>
                    <p className="mono mt-0.5 text-caption leading-snug text-[var(--text-dim)]">{f.formula}</p>
                    <p className="mt-1 text-caption leading-snug text-[var(--text-muted)]">{f.rationale}</p>
                    {measured ? (
                      <p className="mono mt-1 text-small" style={{ color: measured.delta <= 0 ? palette.accent : palette.copper }}>
                        Δ RMSLE {measured.delta >= 0 ? "+" : ""}{measured.delta.toFixed(4)} → {fmtRmsle(measured.rmsle)}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </GlassCard>

          {impact ? (
            <GlassCard>
              <PanelHeader eyebrow="Measured impact" title={`Feature configuration study · ${impact.algorithm}`} subtitle={`Baseline RMSLE ${fmtRmsle(impact.baselineRmsle)} with the default engineered set`} />
              <div className="p-4">
                <DataTable
                  maxHeight={240}
                  rows={impact.rows as unknown as Record<string, unknown>[]}
                  columns={[
                    { key: "configuration", label: "configuration", render: (r) => <span className="text-[var(--text)]">{String(r.configuration)}</span> },
                    { key: "rmsle", label: "RMSLE", align: "right", render: (r) => fmtRmsle(Number(r.rmsle)) },
                    { key: "delta", label: "Δ", align: "right", render: (r) => <span style={{ color: Number(r.delta) <= 0 ? palette.accent : palette.copper }}>{Number(r.delta) >= 0 ? "+" : ""}{Number(r.delta).toFixed(4)}</span> },
                  ]}
                />
                <p className="mt-2 text-caption leading-relaxed text-[var(--text-dim)]">{impact.rows.length ? "Negative Δ means the configuration lowers RMSLE. Results are recorded as experiments so configurations can be restored." : ""}</p>
              </div>
            </GlassCard>
          ) : null}

          <GlassCard>
            <PanelHeader eyebrow="Ensemble learning" title="Blending & stacking" subtitle="Members are the three best algorithms from the last comparison" />
            <div className="grid gap-3 p-4">
              <div className="flex gap-2">
                <NeuButton size="sm" active={ensembleMode === "blend"} onClick={() => setEnsembleMode("blend")}>
                  Weighted blend
                </NeuButton>
                <NeuButton size="sm" active={ensembleMode === "stack"} onClick={() => setEnsembleMode("stack")}>
                  Stacked (ridge meta)
                </NeuButton>
              </div>
              <p className="text-small leading-relaxed text-[var(--text-muted)]">
                {ensembleMode === "blend"
                  ? "Inverse-MSE weights over member out-of-fold predictions."
                  : "Ridge meta-learner whose weights are fitted fold-wise on out-of-fold base predictions, so the reported RMSLE is not optimistic."}
              </p>
              <NeuButton tone="accent" disabled={busy !== null} onClick={() => void runEnsemble()}>
                {busy === "ensemble" ? "Building ensemble…" : `Build ${ensembleMode}`}
              </NeuButton>
            </div>
          </GlassCard>

          <DisclosureNote>
            Model artifacts (preprocessing statistics + coefficients or binned tree tables) are stored as JSONB in PostgreSQL, so any saved model can
            predict offline without retraining. Restoring a historical model reactivates its exact artifact.
          </DisclosureNote>
        </div>
      </div>
    </div>
  );
}

export function ExperimentCenter() {
  const { setContext, notify, refreshBootstrap, setWorkspace } = useStore();
  const palette = usePalette();
  const experiments = useFetch<{ experiments: ExperimentRow[] }>(() => api.get("ml/experiments"), []);
  const models = useFetch<{ models: { id: string; name: string; algorithm: string; isActive: boolean; version: number; metrics: Metrics; configuration: Record<string, unknown>; createdAt: string }[] }>(() => api.get("ml/models"), []);
  const [selected, setSelected] = useState<string[]>([]);

  const rows = experiments.data?.experiments ?? [];
  const compared = rows.filter((r) => selected.includes(r.id));

  useEffect(() => {
    setContext({
      title: "Experiment tracking",
      subtitle: "Every training run, comparison, hyperparameter search and submission is persisted with its full configuration.",
      items: [
        { label: "Experiments", value: fmtNum(rows.length) },
        { label: "Stored models", value: fmtNum(models.data?.models.length ?? 0), hint: `${models.data?.models.filter((m) => m.isActive).length ?? 0} active` },
        { label: "Best RMSLE", value: fmtRmsle(rows.length ? Math.min(...rows.map((r) => Number((r.metrics as { rmsle?: number }).rmsle ?? 9)).filter(Number.isFinite)) : NaN) },
        { label: "Comparing", value: selected.length ? `${selected.length} selected` : "none" },
      ],
      notes: ["Restoring a model reactivates its stored artifact, reproducing previous predictions exactly.", "Export writes a CSV of the selected experiments with parameters, features, metrics and validation strategy."],
      actions: [
        { label: "Export selected", tone: "accent", onClick: () => exportExperiments(compared.length ? compared : rows) },
        { label: "New training run", onClick: () => setWorkspace("lab") },
      ],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setContext, rows, models.data, selected]);

  const exportExperiments = (list: ExperimentRow[]) => {
    if (!list.length) return notify("No experiments to export.", "error");
    const header = ["id", "createdAt", "name", "algorithm", "status", "durationMs", "rmsle", "cvStd", "parameters", "features", "validation"];
    const csv = [
      header.join(","),
      ...list.map((e) =>
        [
          e.id,
          e.createdAt,
          `"${e.name.replace(/"/g, '""')}"`,
          e.algorithm,
          e.status,
          e.durationMs,
          (e.metrics as { rmsle?: number }).rmsle ?? "",
          (e.metrics as { cvStd?: number }).cvStd ?? "",
          `"${JSON.stringify(e.parameters).replace(/"/g, '""')}"`,
          `"${JSON.stringify(e.features).replace(/"/g, '""')}"`,
          `"${JSON.stringify(e.validation).replace(/"/g, '""')}"`,
        ].join(","),
      ),
    ].join("\n");
    downloadText(`estatiq-experiments-${Date.now()}.csv`, csv);
    notify(`Exported ${list.length} experiments.`, "success");
  };

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Experiment Center</p>
          <h1 className="page-title">Reproducible experiment history</h1>
          <p className="page-lede">
            {fmtNum(rows.length)} recorded runs · {fmtNum(models.data?.models.length ?? 0)} stored model artifacts
          </p>
        </div>
        <div className="flex gap-2">
          <NeuButton onClick={() => experiments.reload()}>Refresh</NeuButton>
          <NeuButton tone="accent" onClick={() => exportExperiments(compared.length ? compared : rows)}>
            Export {compared.length ? `${compared.length} selected` : "all"}
          </NeuButton>
        </div>
      </div>

      <div className="grid gap-4 @5xl:grid-cols-[1.4fr_1fr]">
        <GlassCard>
          <PanelHeader eyebrow="History" title="Experiments" subtitle="Newest first — select rows to compare" />
          {experiments.loading ? (
            <div className="p-4"><Loading /></div>
          ) : rows.length ? (
            <DataTable
              maxHeight={520}
              rows={rows as unknown as Record<string, unknown>[]}
              onRowClick={(r) => setSelected((s) => (s.includes(String(r.id)) ? s.filter((x) => x !== String(r.id)) : [...s, String(r.id)]))}
              columns={[
                { key: "sel", label: "cmp", render: (r) => <input type="checkbox" readOnly checked={selected.includes(String(r.id))} className="accent-[var(--accent)]" /> },
                { key: "createdAt", label: "date", render: (r) => <span className="mono text-caption">{fmtDate(String(r.createdAt))}</span> },
                { key: "name", label: "experiment", render: (r) => <span className={selected.includes(String(r.id)) ? "text-[var(--accent)]" : "text-[var(--text)]"}>{String(r.name)}</span> },
                { key: "algorithm", label: "algorithm" },
                { key: "rmsle", label: "RMSLE", align: "right", render: (r) => fmtRmsle(Number((r.metrics as { rmsle?: number }).rmsle ?? NaN)) },
                { key: "durationMs", label: "time", align: "right", render: (r) => `${(Number(r.durationMs) / 1000).toFixed(1)}s` },
                { key: "status", label: "status", render: (r) => <span className={String(r.status) === "completed" ? "text-[var(--success)]" : "text-[var(--danger)]"}>{String(r.status)}</span> },
              ]}
            />
          ) : (
            <div className="p-4">
              <EmptyState title="No experiments recorded" message="Train or compare models in the Model Laboratory; every run is logged here with parameters, features, validation strategy and metrics." action={<NeuButton tone="accent" size="sm" onClick={() => setWorkspace("lab")}>Open Model Laboratory</NeuButton>} />
            </div>
          )}
        </GlassCard>

        <div className="grid content-start gap-4">
          <GlassCard>
            <PanelHeader eyebrow="Performance history" title="RMSLE over time" subtitle="Chronological order — spot regressions and improvements" />
            <div className="p-4">
              {rows.length > 1 ? (
                <PriceLineChart
                  data={[...rows].reverse().map((r, i) => ({ run: `#${i + 1}`, RMSLE: Number(((r.metrics as { rmsle?: number }).rmsle ?? 0).toFixed(4)) }))}
                  xKey="run"
                  series={[{ key: "RMSLE", name: "RMSLE" }]}
                  money={false}
                  height={200}
                />
              ) : (
                <EmptyState title="Not enough runs" message="At least two experiments are needed to draw a performance trend." />
              )}
            </div>
          </GlassCard>

          <GlassCard>
            <PanelHeader eyebrow="Model registry" title="Stored artifacts" subtitle="Restore any model to reproduce its predictions exactly" />
            <div className="grid gap-2 p-4">
              {models.data?.models.length ? (
                models.data.models.map((m) => (
                  <div key={m.id} className={`glass-sunken rounded-xl px-3 py-2 ${m.isActive ? "border-[var(--accent)]" : ""}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-body font-semibold text-[var(--text)]">{m.name}</p>
                      {m.isActive ? <Badge tone="accent">active</Badge> : <Badge>v{m.version}</Badge>}
                    </div>
                    <p className="mono mt-0.5 text-caption text-[var(--text-dim)]">
                      {m.algorithm} · RMSLE {fmtRmsle(m.metrics.rmsle)} · {fmtDate(m.createdAt)}
                    </p>
                    <div className="mt-2 flex gap-2">
                      <NeuButton
                        size="sm"
                        tone={m.isActive ? "neutral" : "accent"}
                        disabled={m.isActive}
                        onClick={async () => {
                          try {
                            await api.post("ml/activate", { modelId: m.id });
                            await refreshBootstrap();
                            models.reload();
                            notify(`Model "${m.name}" restored and activated.`, "success");
                          } catch (err) {
                            notify((err as Error).message, "error");
                          }
                        }}
                      >
                        {m.isActive ? "In use" : "Restore"}
                      </NeuButton>
                      <NeuButton
                        size="sm"
                        onClick={() => downloadText(`${m.algorithm}-${m.id}.json`, JSON.stringify({ name: m.name, metrics: m.metrics, configuration: m.configuration }, null, 2), "application/json")}
                      >
                        Export config
                      </NeuButton>
                    </div>
                  </div>
                ))
              ) : (
                <EmptyState title="No models stored" message="Train a model to persist its artifact in the cloud repository." />
              )}
            </div>
          </GlassCard>

          {compared.length > 1 ? (
            <GlassCard>
              <PanelHeader eyebrow="Comparison" title={`${compared.length} experiments`} subtitle="Parameters, features and validation side by side" />
              <div className="p-4">
                <GroupedBarChart
                  data={compared.map((c) => ({ name: c.name.slice(0, 18), RMSLE: Number(((c.metrics as { rmsle?: number }).rmsle ?? 0).toFixed(4)) }))}
                  xKey="name"
                  series={[{ key: "RMSLE", name: "RMSLE", color: palette.copper }]}
                  money={false}
                  height={200}
                />
                <div className="mt-3 grid gap-2">
                  {compared.map((c) => (
                    <div key={c.id} className="glass-sunken rounded-xl px-3 py-2">
                      <p className="text-body font-semibold text-[var(--text)]">{c.name}</p>
                      <p className="mono mt-0.5 text-caption leading-snug text-[var(--text-dim)]">{JSON.stringify(c.parameters)}</p>
                      <p className="mono mt-0.5 text-caption leading-snug text-[var(--text-dim)]">{JSON.stringify(c.features)}</p>
                    </div>
                  ))}
                </div>
              </div>
            </GlassCard>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function KaggleStudio() {
  const { bootstrap, setContext, notify, refreshBootstrap } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const [submission, setSubmission] = useState<{ csv: string; validation: Record<string, unknown>; model: { label: string; rmsle: number } } | null>(null);
  const [uploadName, setUploadName] = useState("");
  const datasets = useFetch<{ datasets: { name: string; split: string; rowCount: number; columnCount: number; source: string; createdAt: string }[] }>(
    () => api.get<{ datasets: { name: string; split: string; rowCount: number; columnCount: number; source: string; createdAt: string }[] }>("cloud/overview").then((r) => ({ datasets: r.datasets })),
    [bootstrap?.dataset.rows],
  );

  useEffect(() => {
    setContext({
      title: "Kaggle Studio",
      subtitle: "Official competition workflow: import → validate schema → train → predict → export submission.csv.",
      items: [
        { label: "Training set", value: fmtNum(bootstrap?.dataset.rows ?? 0), hint: "train.csv · 81 columns incl. SalePrice" },
        { label: "Test set", value: fmtNum(bootstrap?.dataset.testRows ?? 0), hint: "test.csv · Id 1461–2919, no target" },
        { label: "Active model", value: bootstrap?.activeModel?.label ?? "none", hint: bootstrap?.activeModel ? `RMSLE ${fmtRmsle(bootstrap.activeModel.rmsle)}` : undefined },
        { label: "Required format", value: "Id,SalePrice", hint: "row order and identifiers preserved exactly" },
      ],
      notes: [
        "Submissions are generated locally and downloaded to your machine. ESTATIQ AI never uploads to Kaggle and never asks for Kaggle credentials.",
        "Validation checks row count, column names, identifier ordering, missing values and non-positive prices before export.",
      ],
      actions: [{ label: "Generate submission.csv", tone: "accent", onClick: () => void generate() }],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setContext, bootstrap, submission]);

  const generate = async () => {
    setBusy("generate");
    try {
      const res = await api.post<{ csv: string; validation: Record<string, unknown>; model: { label: string; rmsle: number } }>("ml/submission", { clipToTrainingEnvelope: true });
      setSubmission(res);
      await refreshBootstrap();
      notify(`Submission generated: ${String(res.validation.rowCount)} rows · valid: ${String(res.validation.valid)}`, "success");
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const onUpload = async (file: File, split: "train" | "test") => {
    setBusy("upload");
    try {
      const text = await file.text();
      const res = await api.post<{ rows: number; hasTarget: boolean }>("data/import", { name: uploadName || file.name, split, csv: text });
      notify(`Imported ${file.name}: ${res.rows} rows${res.hasTarget ? " with SalePrice target" : " (no target column)"}.`, "success");
      await refreshBootstrap();
      datasets.reload();
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Kaggle Studio</p>
          <h1 className="page-title">House Prices — Advanced Regression Techniques</h1>
          <p className="page-lede">{bootstrap?.dataset.origin}</p>
        </div>
        <NeuButton tone="accent" size="lg" disabled={busy !== null || !bootstrap?.activeModel} onClick={() => void generate()}>
          {busy === "generate" ? "Predicting 1,459 rows…" : "Generate submission.csv"}
        </NeuButton>
      </div>

      <div className="grid gap-4 @4xl:grid-cols-3">
        <Stat label="Training records" value={fmtNum(bootstrap?.dataset.rows ?? 0)} hint="Id 1–1460 · target SalePrice" />
        <Stat label="Test records" value={fmtNum(bootstrap?.dataset.testRows ?? 0)} hint="Id 1461–2919 · labels withheld" />
        <Stat label="Explanatory variables" value="79" hint="36 numeric · 43 categorical" tone="accent" />
      </div>

      <div className="grid gap-4 @5xl:grid-cols-2">
        <GlassCard>
          <PanelHeader eyebrow="Step 1" title="Import competition files" subtitle="Bundled files are already validated; uploads are schema-checked on import" />
          <div className="grid gap-3 p-4">
            <DataTable
              maxHeight={220}
              rows={(datasets.data?.datasets ?? []) as unknown as Record<string, unknown>[]}
              columns={[
                { key: "name", label: "dataset", render: (r) => <span className="text-[var(--text)]">{String(r.name)}</span> },
                { key: "split", label: "split", render: (r) => <Badge tone={String(r.split) === "train" ? "accent" : "neutral"}>{String(r.split)}</Badge> },
                { key: "rowCount", label: "rows", align: "right", render: (r) => fmtNum(Number(r.rowCount)) },
                { key: "columnCount", label: "cols", align: "right" },
                { key: "source", label: "source", render: (r) => String(r.source) },
              ]}
            />
            <Field label="dataset name (optional)" hint="Used for train.csv / test.csv / sample_submission.csv imports">
              <input className="input-neu" value={uploadName} onChange={(e) => setUploadName(e.target.value)} placeholder="e.g. house-prices test.csv" />
            </Field>
            <div className="flex flex-wrap gap-2">
              <label className="neu-btn cursor-pointer px-4 py-2 text-body">
                Import train.csv
                <input type="file" accept=".csv,text/csv" className="hidden" disabled={busy !== null} onChange={(e) => e.target.files?.[0] && void onUpload(e.target.files[0], "train")} />
              </label>
              <label className="neu-btn cursor-pointer px-4 py-2 text-body">
                Import test.csv
                <input type="file" accept=".csv,text/csv" className="hidden" disabled={busy !== null} onChange={(e) => e.target.files?.[0] && void onUpload(e.target.files[0], "test")} />
              </label>
            </div>
            <DisclosureNote>
              Original files are never modified. Imported datasets are stored as separate records so the bundled Kaggle split always remains available.
            </DisclosureNote>
          </div>
        </GlassCard>

        <GlassCard>
          <PanelHeader eyebrow="Steps 2–4" title="Validate · predict · export" subtitle="Predictions preserve test identifiers and row order exactly" />
          <div className="grid gap-3 p-4">
            {!bootstrap?.activeModel ? (
              <EmptyState title="No active model" message="Train a model in the Model Laboratory first — the submission uses the active artifact." />
            ) : submission ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(submission.validation)
                    .filter(([, v]) => typeof v === "number" || typeof v === "boolean" || typeof v === "string")
                    .map(([k, v]) => (
                      <div key={k} className="glass-sunken rounded-xl px-3 py-2">
                        <p className="eyebrow truncate">{k}</p>
                        <p className={`mono text-body ${v === false || (typeof v === "number" && v > 0 && /missing|invalid|problems/i.test(k)) ? "text-[var(--danger)]" : "text-[var(--text)]"}`}>{String(v)}</p>
                      </div>
                    ))}
                </div>
                <div className="glass-sunken rounded-xl p-3">
                  <p className="eyebrow mb-1">submission.csv preview</p>
                  <pre className="mono scroll-thin max-h-40 overflow-auto text-small leading-relaxed text-[var(--text-muted)]">{submission.csv.split("\n").slice(0, 12).join("\n")}</pre>
                </div>
                <div className="flex flex-wrap gap-2">
                  <NeuButton tone="accent" onClick={() => downloadText("submission.csv", submission.csv)}>
                    Download submission.csv
                  </NeuButton>
                  <NeuButton
                    onClick={() => {
                      downloadText(
                        "estatiq-submission-report.md",
                        [
                          "# ESTATIQ AI — Kaggle submission report",
                          `Generated: ${fmtDate(new Date().toISOString())}`,
                          `Model: ${submission.model.label} · CV RMSLE ${submission.model.rmsle.toFixed(4)}`,
                          "",
                          "## Validation",
                          ...Object.entries(submission.validation).map(([k, v]) => `- ${k}: ${JSON.stringify(v)}`),
                        ].join("\n"),
                        "text/markdown",
                      );
                      notify("Validation report downloaded.", "success");
                    }}
                  >
                    Download validation report
                  </NeuButton>
                </div>
              </>
            ) : (
              <EmptyState title="Ready to predict" message="Press “Generate submission.csv” to run the active model over all 1,459 test rows, validate the output and download the competition file." />
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
