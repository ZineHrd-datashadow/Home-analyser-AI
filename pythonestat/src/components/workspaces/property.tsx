"use client";

/**
 * Property Valuation Studio + 3D House Studio.
 *
 * Valuation: grouped feature entry over the real Ames vocabulary, model
 * prediction with an empirically calibrated interval, driver attributions,
 * nearest historical sales, a downloadable report and a What-If simulator.
 * House Studio: procedural 3D representation driven by the same feature set,
 * with camera presets, material modes, structural toggles and comparison.
 */
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { api, downloadText, fmtDate, fmtNum, fmtUSD } from "@/lib/api";
import { COLUMNS, COLUMN_MAP, FEATURE_GROUPS, NEIGHBORHOOD_NAMES, ORDINAL_SCALES, type ColumnMeta, type FeatureGroup } from "@/lib/ames/meta";
import type { AmesRow } from "@/lib/types";
import { Badge, DisclosureNote, EmptyState, Field, GlassCard, Loading, NeuButton, PanelHeader, SectionTitle, Slider, Stat, Toggle, useFetch } from "@/components/ui";
import { ContributionBars, usePalette } from "@/components/charts";
import { House3D, houseParamsFromRow, type CameraView } from "@/components/three/House3D";
import type { PredictionResponse } from "@/lib/api";

interface RecordRow {
  id: number;
  price: number | null;
  row: AmesRow;
}

function FeatureField({ meta, value, onChange, neighborhoodOptions }: { meta: ColumnMeta; value: string | number | null; onChange: (v: string | number | null) => void; neighborhoodOptions: string[] }) {
  if (meta.kind === "categorical") {
    const options = meta.key === "Neighborhood" ? neighborhoodOptions : (meta.options ?? []);
    return (
      <Field label={meta.key} hint={meta.description}>
        <select className="input-neu" value={value === null ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}>
          <option value="">— not specified —</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {meta.key === "Neighborhood" ? `${o} — ${NEIGHBORHOOD_NAMES[o] ?? ""}` : o}
            </option>
          ))}
        </select>
      </Field>
    );
  }
  if (meta.kind === "ordinal") {
    const options = ORDINAL_SCALES[meta.key] ?? meta.options ?? [];
    return (
      <Field label={meta.key} hint={`${options.length} documented levels (NA = feature absent)`}>
        <select className="input-neu" value={value === null ? "NA" : String(value)} onChange={(e) => onChange(e.target.value === "NA" ? null : e.target.value)}>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </Field>
    );
  }
  const min = meta.min ?? 0;
  const max = meta.max ?? 100;
  const num = typeof value === "number" ? value : Number(value ?? min);
  return (
    <div>
      <Slider label={meta.key} value={Number.isFinite(num) ? num : min} min={min} max={max} step={meta.step ?? 1} unit={meta.unit} onChange={(v) => onChange(v)} />
      <div className="mt-1 flex items-center gap-2">
        <input type="number" className="input-neu py-1 text-small" value={Number.isFinite(num) ? num : ""} min={min} max={max} step={meta.step ?? 1} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
        {meta.description ? <span className="text-caption leading-snug text-[var(--text-dim)]">{meta.description}</span> : null}
      </div>
    </div>
  );
}

export function PropertyValuation() {
  const { draft, patchDraft, setDraft, neighborhoods, setContext, setWorkspace, notify, bootstrap, selectedNeighborhood } = useStore();
  const palette = usePalette();
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [whatIf, setWhatIf] = useState<{ baseline: AmesRow; result: { before: { price: number; low: number; high: number }; after: { price: number; low: number; high: number }; delta: number; deltaPct: number; drivers: { feature: string; before: number; after: number; delta: number }[]; method: string; note: string } } | null>(null);
  const samples = useFetch<{ rows: RecordRow[] }>(() => api.get("data/records", { limit: 6, sort: "SalePrice", dir: "desc" }), []);

  const coreGroups: FeatureGroup[] = ["GENERAL", "DIMENSIONS", "ROOMS", "CONSTRUCTION", "GARAGE", "OUTDOOR"];
  const advancedGroups: FeatureGroup[] = ["BASEMENT", "SITE", "SALE"];
  const neighborhoodOptions = neighborhoods.map((n) => n.code);

  const predict = async (row: AmesRow = draft) => {
    setBusy(true);
    try {
      const res = await api.post<PredictionResponse>("ml/predict", { features: row });
      setResult(res);
      notify(`Estimated ${fmtUSD(res.price)} with ${res.model.label} (RMSLE ${res.model.rmsle.toFixed(4)})`, "success");
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (selectedNeighborhood && draft.Neighborhood !== selectedNeighborhood) patchDraft({ Neighborhood: selectedNeighborhood });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNeighborhood]);

  useEffect(() => {
    setContext({
      title: "Selected property",
      subtitle: "Feature vector currently loaded in the valuation studio — the same vector drives the 3D House Studio and Explainable AI.",
      items: [
        { label: "Neighbourhood", value: String(draft.Neighborhood ?? "—"), hint: NEIGHBORHOOD_NAMES[String(draft.Neighborhood ?? "")] },
        { label: "Living area", value: `${fmtNum(Number(draft.GrLivArea ?? 0))} sq ft`, hint: `${fmtNum(Number(draft["1stFlrSF"] ?? 0))} first · ${fmtNum(Number(draft["2ndFlrSF"] ?? 0))} second` },
        { label: "Quality", value: `${draft.OverallQual ?? "—"}/10`, hint: `condition ${draft.OverallCond ?? "—"}` },
        { label: "Garage", value: `${draft.GarageCars ?? 0} cars · ${fmtNum(Number(draft.GarageArea ?? 0))} sq ft` },
        { label: "Built", value: String(draft.YearBuilt ?? "—"), hint: `remodel ${draft.YearRemodAdd ?? "—"}` },
        { label: "Estimate", value: result ? fmtUSD(result.price) : "not computed", hint: result ? `90% interval ${fmtUSD(result.low)} – ${fmtUSD(result.high)}` : "Press Estimate value" },
        { label: "Model", value: bootstrap?.activeModel?.label ?? "none", hint: bootstrap?.activeModel ? `trained ${fmtDate(bootstrap.activeModel.createdAt)}` : "Train a model first" },
      ],
      notes: [
        "Intervals are empirical out-of-fold residual quantiles from cross-validation, so the stated coverage is measured, not assumed.",
        "Predictions describe historical Ames (2006–2010) pricing behaviour; they are not live market valuations.",
      ],
      actions: [
        { label: result ? "Re-estimate" : "Estimate value", tone: "accent", onClick: () => void predict() },
        { label: "Open in 3D studio", onClick: () => setWorkspace("house") },
        { label: "Explain prediction", onClick: () => setWorkspace("xai") },
      ],
    });
  }, [setContext, draft, result, bootstrap, setWorkspace]);

  const grouped = (groups: FeatureGroup[]) =>
    groups.map((g) => ({ group: g, columns: COLUMNS.filter((c) => c.group === g && (c.core || showAdvanced)) }));

  const downloadReport = () => {
    if (!result) return;
    const lines = [
      "# ESTATIQ AI — Property valuation report",
      "",
      `Generated: ${fmtDate(result.predictedAt)}`,
      `Model: ${result.model.label} (${result.model.algorithm}) · CV RMSLE ${result.model.rmsle.toFixed(4)}`,
      `Estimated price: ${fmtUSD(result.price)}`,
      `90% interval: ${fmtUSD(result.low)} – ${fmtUSD(result.high)} (empirical OOF residual quantiles, measured coverage ${(result.intervalCoverage * 100).toFixed(1)}%)`,
      "",
      "## Input features",
      ...Object.entries(draft).map(([k, v]) => `- ${k}: ${v === null ? "NA" : v}`),
      "",
      "## Main influencing features",
      ...[...result.explanation.positive, ...result.explanation.negative].map((c) => `- ${c.feature}: ${c.priceImpact >= 0 ? "+" : ""}${fmtUSD(c.priceImpact)} (${c.method})`),
      "",
      "## Similar historical sales",
      ...result.similar.map((s) => `- Id ${s.id}: ${fmtUSD(s.price ?? 0)} · ${s.neighborhood} · ${fmtNum(s.grLivArea)} sqft · qual ${s.overallQual} · built ${s.yearBuilt} (distance ${s.distance.toFixed(3)})`),
      "",
      `Attribution method: ${result.explanation.method}. ${result.explanation.note}`,
      "Disclaimer: historical Ames, Iowa dataset (Kaggle). Not a live market valuation, appraisal or architectural reconstruction.",
    ];
    downloadText(`estatiq-valuation-${Date.now()}.md`, lines.join("\n"), "text/markdown");
    notify("Valuation report downloaded (Markdown).", "success");
  };

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Property Valuation Studio</p>
          <h1 className="page-title">Predictive price intelligence</h1>
          <p className="page-lede">
            Configure a property across {coreGroups.length} feature groups; every input maps to a real Ames column with its documented vocabulary.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <NeuButton tone="accent" size="lg" disabled={busy || !bootstrap?.activeModel} onClick={() => void predict()}>
            {busy ? "Computing…" : result ? "Re-estimate value" : "Estimate value"}
          </NeuButton>
          <NeuButton onClick={() => setShowAdvanced((v) => !v)} active={showAdvanced}>
            {showAdvanced ? "Hide advanced" : "Advanced options"}
          </NeuButton>
          <NeuButton onClick={downloadReport} disabled={!result}>
            Download report
          </NeuButton>
        </div>
      </div>

      {!bootstrap?.activeModel ? (
        <DisclosureNote>
          <strong className="text-[var(--warning)]">No model trained yet.</strong> Open the Model Laboratory and train any regressor — the artifact is stored
          in PostgreSQL and reused here for prediction, intervals, attributions and the Kaggle submission builder.
        </DisclosureNote>
      ) : null}

      <div className="grid gap-4 @5xl:grid-cols-[1.05fr_1fr]">
        <div className="grid content-start gap-4">
          {grouped(coreGroups).map(({ group, columns }) => (
            <GlassCard key={group}>
              <PanelHeader eyebrow="Feature group" title={group} subtitle={`${columns.length} documented Ames variables`} />
              <div className="grid gap-3.5 p-4 @xl:grid-cols-2">
                {columns.map((meta) => (
                  <FeatureField
                    key={meta.key}
                    meta={meta}
                    value={draft[meta.key] ?? null}
                    neighborhoodOptions={neighborhoodOptions}
                    onChange={(v) => patchDraft({ [meta.key]: v })}
                  />
                ))}
              </div>
            </GlassCard>
          ))}

          {showAdvanced ? (
            <>
              {grouped(advancedGroups).map(({ group, columns }) => (
                <GlassCard key={group}>
                  <PanelHeader eyebrow="Advanced" title={group} subtitle="Remaining relevant dataset columns" />
                  <div className="grid gap-3.5 p-4 @xl:grid-cols-2">
                    {columns.map((meta) => (
                      <FeatureField key={meta.key} meta={meta} value={draft[meta.key] ?? null} neighborhoodOptions={neighborhoodOptions} onChange={(v) => patchDraft({ [meta.key]: v })} />
                    ))}
                  </div>
                </GlassCard>
              ))}
              <GlassCard>
                <PanelHeader eyebrow="Advanced" title="Remaining columns" subtitle="Every other Ames column accepted by the model (free-form)" />
                <div className="grid gap-3 p-4 @xl:grid-cols-3">
                  {Object.keys(COLUMN_MAP)
                    .filter((k) => !COLUMNS.some((c) => c.key === k && (c.core || showAdvanced)))
                    .slice(0, 12)
                    .map((k) => (
                      <Field key={k} label={k}>
                        <input className="input-neu" value={draft[k] === null || draft[k] === undefined ? "" : String(draft[k])} onChange={(e) => patchDraft({ [k]: e.target.value === "" ? null : isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value) })} />
                      </Field>
                    ))}
                </div>
              </GlassCard>
            </>
          ) : null}

          <GlassCard>
            <PanelHeader eyebrow="Historical samples" title="Load a real record" subtitle="Highest-priced training sales — loads the complete feature vector" />
            <div className="grid gap-2 p-4 @xl:grid-cols-2">
              {samples.data?.rows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setDraft({ ...r.row, SalePrice: null });
                    setResult(null);
                    notify(`Loaded record Id ${r.id} (${fmtUSD(r.price ?? 0)} actual) into the studio.`, "info");
                  }}
                  className="glass-sunken rounded-xl px-3 py-2 text-left transition-colors hover:border-[var(--accent)]"
                >
                  <p className="mono text-small text-[var(--text-dim)]">Id {r.id}</p>
                  <p className="text-body font-semibold text-[var(--text)]">{fmtUSD(r.price ?? 0)}</p>
                  <p className="mono text-caption text-[var(--text-dim)]">
                    {String(r.row.Neighborhood ?? "")} · {fmtNum(Number(r.row.GrLivArea ?? 0))} sqft · Q{String(r.row.OverallQual ?? "")} · {String(r.row.YearBuilt ?? "")}
                  </p>
                </button>
              )) ?? <Loading label="Loading records…" />}
            </div>
          </GlassCard>
        </div>

        <div className="grid content-start gap-4">
          <GlassCard strong>
            <PanelHeader
              eyebrow="Prediction"
              title="Estimated selling price"
              subtitle={result ? `${result.model.label} · trained ${fmtDate(result.model.trainedAt)} · predicted ${fmtDate(result.predictedAt)}` : "Awaiting first estimate"}
              right={result ? <Badge tone="accent">RMSLE {result.model.rmsle.toFixed(4)}</Badge> : undefined}
            />
            <div className="grid gap-4 p-5">
              {result ? (
                <>
                  <div className="text-center">
                    <p className="font-display text-[2.6rem] font-semibold leading-none text-[var(--accent)]">{fmtUSD(result.price)}</p>
                    <p className="mt-2 text-body text-[var(--text-muted)]">
                      calibrated 90% interval <span className="mono text-[var(--text)]">{fmtUSD(result.low)} – {fmtUSD(result.high)}</span>
                    </p>
                    <p className="mt-1 text-caption text-[var(--text-dim)]">
                      measured out-of-fold coverage {(result.intervalCoverage * 100).toFixed(1)}% · baseline (background mean property) {fmtUSD(result.explanation.baselinePrice)}
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Stat label="Low" value={fmtUSD(result.low)} />
                    <Stat label="Estimate" value={fmtUSD(result.price)} tone="accent" />
                    <Stat label="High" value={fmtUSD(result.high)} />
                  </div>
                  <div className="relative h-3 rounded-full" style={{ background: `linear-gradient(90deg, ${palette.copper}, ${palette.accent})` }}>
                    <span
                      className="absolute top-1/2 h-5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--text)]"
                      style={{ left: `${Math.max(2, Math.min(98, ((result.price - result.low) / Math.max(result.high - result.low, 1)) * 100))}%` }}
                    />
                  </div>
                  {result.advisories.length ? (
                    <div className="grid gap-1.5">
                      {result.advisories.map((a, i) => (
                        <p key={i} className={`text-small sev-${a.severity}`}>
                          ⚠ {a.title}
                        </p>
                      ))}
                    </div>
                  ) : null}
                </>
              ) : (
                <EmptyState title="No estimate yet" message="Press “Estimate value” to run the active model on the feature vector at the left. Results include the interval, drivers and nearest historical sales." />
              )}
            </div>
          </GlassCard>

          {result ? (
            <>
              <GlassCard>
                <PanelHeader eyebrow={`Attribution · ${result.explanation.method}`} title="Main influencing features" subtitle={result.explanation.note} />
                <div className="p-4">
                  <ContributionBars data={[...result.explanation.positive, ...result.explanation.negative].slice(0, 14).map((c) => ({ feature: c.feature, priceImpact: c.priceImpact }))} height={330} />
                </div>
              </GlassCard>

              <GlassCard>
                <PanelHeader eyebrow="Comparables" title="Similar historical observations" subtitle="k-nearest neighbours in standardized feature space (numeric block)" />
                <div className="grid gap-2 p-4">
                  {result.similar.map((s) => (
                    <div key={s.id} className="glass-sunken flex items-center justify-between gap-3 rounded-xl px-3 py-2">
                      <div className="min-w-0">
                        <p className="mono text-small text-[var(--text-dim)]">
                          Id {s.id} · {s.neighborhood} · distance {s.distance.toFixed(3)}
                        </p>
                        <p className="text-body text-[var(--text-muted)]">
                          {fmtNum(s.grLivArea)} sqft · Q{s.overallQual} · built {s.yearBuilt} · {s.garageCars} cars
                        </p>
                      </div>
                      <p className="mono shrink-0 text-ui font-semibold text-[var(--accent)]">{fmtUSD(s.price ?? 0)}</p>
                    </div>
                  ))}
                </div>
              </GlassCard>

              <GlassCard>
                <PanelHeader eyebrow="What-If simulator" title="Recalculate after changing characteristics" subtitle="Baseline = the property as it was at the last estimate; modified = the current form" />
                <div className="grid gap-3 p-4">
                  <div className="flex flex-wrap gap-2">
                    <NeuButton
                      size="sm"
                      tone="accent"
                      onClick={async () => {
                        try {
                          const res = await api.post<{ before: { price: number; low: number; high: number }; after: { price: number; low: number; high: number }; delta: number; deltaPct: number; drivers: { feature: string; before: number; after: number; delta: number }[]; method: string; note: string }>(
                            "ml/whatif",
                            { baseline: whatIf?.baseline ?? draft, modified: draft },
                          );
                          setWhatIf({ baseline: (whatIf?.baseline ?? draft) as AmesRow, result: res });
                        } catch (err) {
                          notify((err as Error).message, "error");
                        }
                      }}
                    >
                      Run what-if vs baseline
                    </NeuButton>
                    <NeuButton size="sm" onClick={() => { setWhatIf({ baseline: { ...draft }, result: whatIf?.result ?? { before: { price: result.price, low: result.low, high: result.high }, after: { price: result.price, low: result.low, high: result.high }, delta: 0, deltaPct: 0, drivers: [], method: "exact-linear", note: "" } }); notify("Baseline captured from the current feature vector.", "info"); }}>
                      Capture baseline
                    </NeuButton>
                  </div>
                  {whatIf?.result ? (
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        <Stat label="Baseline" value={fmtUSD(whatIf.result.before.price)} />
                        <Stat label="Modified" value={fmtUSD(whatIf.result.after.price)} tone="accent" />
                        <Stat label="Change" value={`${whatIf.result.delta >= 0 ? "+" : ""}${fmtUSD(whatIf.result.delta)}`} tone={whatIf.result.delta >= 0 ? "success" : "danger"} hint={`${whatIf.result.deltaPct >= 0 ? "+" : ""}${whatIf.result.deltaPct.toFixed(2)}%`} />
                      </div>
                      <div>
                        <SectionTitle>Contributing features</SectionTitle>
                        <ContributionBars data={whatIf.result.drivers.filter((d) => Math.abs(d.delta) > 1).slice(0, 12).map((d) => ({ feature: d.feature, priceImpact: d.delta }))} height={Math.max(140, whatIf.result.drivers.length * 22)} />
                      </div>
                      <p className="text-caption leading-relaxed text-[var(--text-dim)]">{whatIf.result.note}</p>
                    </>
                  ) : (
                    <p className="text-small leading-relaxed text-[var(--text-muted)]">
                      Capture a baseline, change any characteristic in the form (living area, garage capacity, quality, neighbourhood…) and run the
                      simulator to see the price delta and the features that drove it.
                    </p>
                  )}
                </div>
              </GlassCard>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function HouseStudio() {
  const { draft, patchDraft, graphics, reducedMotion, setContext, notify, bootstrap, setWorkspace } = useStore();
  const palette = usePalette();
  const [view, setView] = useState<CameraView>("iso");
  const [autoRotate, setAutoRotate] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [showFoundation, setShowFoundation] = useState(true);
  const [showSite, setShowSite] = useState(true);
  const [transparentRoof, setTransparentRoof] = useState(false);
  const [materialMode, setMaterialMode] = useState<"realistic" | "clay" | "blueprint">("realistic");
  const [selectedPart, setSelectedPart] = useState<string | null>(null);
  const [partInfo, setPartInfo] = useState<{ part: string; feature: string; label: string } | null>(null);
  const [dims, setDims] = useState<{ width: number; depth: number; height: number; stories: number; volumeM3: number } | null>(null);
  const [compare, setCompare] = useState(false);
  const [compareRow, setCompareRow] = useState<AmesRow | null>(null);
  const [estimate, setEstimate] = useState<PredictionResponse | null>(null);
  const [compareEstimate, setCompareEstimate] = useState<PredictionResponse | null>(null);
  const comparables = useFetch<{ rows: RecordRow[] }>(() => api.get("data/records", { limit: 12, sort: "SalePrice", dir: "desc" }), []);

  const params = useMemo(() => houseParamsFromRow(draft), [draft]);
  const compareParams = useMemo(() => (compareRow ? houseParamsFromRow(compareRow) : null), [compareRow]);

  useEffect(() => {
    if (!bootstrap?.activeModel) return;
    api
      .post<PredictionResponse>("ml/predict", { features: draft })
      .then(setEstimate)
      .catch(() => setEstimate(null));
    if (compareRow) {
      api
        .post<PredictionResponse>("ml/predict", { features: compareRow })
        .then(setCompareEstimate)
        .catch(() => setCompareEstimate(null));
    } else setCompareEstimate(null);
  }, [draft, compareRow, bootstrap?.activeModel]);

  useEffect(() => {
    setContext({
      title: partInfo ? `${partInfo.label}` : "3D property representation",
      subtitle: partInfo
        ? `Rendered component linked to the Ames feature ${partInfo.feature}. The link shows the feature's model contribution — the rendered geometry itself did not cause the price.`
        : "Procedural architecture generated from the property's real feature values.",
      items: [
        { label: "Style", value: `${draft.HouseStyle ?? "—"} · ${draft.RoofStyle ?? "—"} roof` },
        { label: "Footprint", value: dims ? `${dims.width.toFixed(1)} × ${dims.depth.toFixed(1)} m` : "—", hint: dims ? `${dims.stories} storey · ${dims.height.toFixed(1)} m ridge height` : undefined },
        { label: "Living area", value: `${fmtNum(Number(draft.GrLivArea ?? 0))} sq ft`, hint: `${fmtNum(Number(draft.TotalBsmtSF ?? 0))} sq ft basement` },
        { label: "Garage", value: `${draft.GarageCars ?? 0} cars`, hint: `${fmtNum(Number(draft.GarageArea ?? 0))} sq ft · ${String(draft.GarageType ?? "NA")}` },
        { label: "Quality", value: `${draft.OverallQual ?? "—"}/10`, hint: `exterior ${String(draft.ExterQual ?? "TA")} · ${String(draft.Exterior1st ?? "—")}` },
        { label: "Estimated price", value: estimate ? fmtUSD(estimate.price) : "no active model", hint: estimate ? `${fmtUSD(estimate.low)} – ${fmtUSD(estimate.high)}` : undefined },
        { label: "Outdoor", value: `deck ${fmtNum(Number(draft.WoodDeckSF ?? 0))} · porch ${fmtNum(Number(draft.OpenPorchSF ?? 0))} sq ft`, hint: `pool ${fmtNum(Number(draft.PoolArea ?? 0))} sq ft · fence ${String(draft.Fence ?? "NA")}` },
      ],
      notes: [
        "Approximate visualization only: the Kaggle dataset contains no plans, elevations or coordinates, so this is not an architectural reconstruction of an actual property.",
        "Geometry is derived from GrLivArea / 1stFlrSF / 2ndFlrSF (footprint & storeys), HouseStyle, RoofStyle, GarageCars & GarageArea, porch / deck / pool / fence surfaces, room counts and exterior material & quality.",
      ],
      actions: [
        { label: "Edit features", tone: "accent", onClick: () => setWorkspace("valuation") },
        { label: compare ? "Exit comparison" : "Compare properties", onClick: () => setCompare((c) => !c) },
        { label: "Explain price", onClick: () => setWorkspace("xai") },
      ],
    });
  }, [setContext, partInfo, draft, dims, estimate, compare, setWorkspace]);

  const controls = (
    <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-2.5">
      {(["iso", "front", "side", "rear", "roof", "bird"] as CameraView[]).map((v) => (
        <NeuButton key={v} size="sm" active={view === v} onClick={() => setView(v)}>
          {v}
        </NeuButton>
      ))}
      <span className="mx-1 h-5 w-px bg-[var(--border)]" />
      <NeuButton size="sm" active={autoRotate} onClick={() => setAutoRotate((v) => !v)}>
        Orbit
      </NeuButton>
      <NeuButton size="sm" active={wireframe} onClick={() => setWireframe((v) => !v)}>
        Wireframe
      </NeuButton>
      <NeuButton size="sm" active={transparentRoof} onClick={() => setTransparentRoof((v) => !v)}>
        X-ray roof
      </NeuButton>
      <NeuButton size="sm" active={showFoundation} onClick={() => setShowFoundation((v) => !v)}>
        Foundation
      </NeuButton>
      <NeuButton size="sm" active={showSite} onClick={() => setShowSite((v) => !v)}>
        Site
      </NeuButton>
      <span className="mx-1 h-5 w-px bg-[var(--border)]" />
      {(["realistic", "clay", "blueprint"] as const).map((m) => (
        <NeuButton key={m} size="sm" active={materialMode === m} onClick={() => setMaterialMode(m)}>
          {m}
        </NeuButton>
      ))}
    </div>
  );

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">3D House Studio</p>
          <h1 className="page-title">Procedural property modelling</h1>
          <p className="page-lede">
            Geometry reacts live to living area, storeys, roof and garage configuration, outdoor surfaces, material and quality.
          </p>
        </div>
        <div className="flex gap-2">
          <NeuButton tone="accent" active={compare} onClick={() => setCompare((c) => !c)}>
            {compare ? "Exit comparison" : "3D comparison"}
          </NeuButton>
          <NeuButton onClick={() => setWorkspace("valuation")}>Edit features</NeuButton>
        </div>
      </div>

      <DisclosureNote>
        <strong className="text-[var(--copper)]">Approximate visualization.</strong> This model is generated from dataset features for spatial analysis.
        It is not a survey, plan or reconstruction of a real Kaggle property, and it is never presented as a specific address.
      </DisclosureNote>

      <div className={`grid gap-4 ${compare ? "@5xl:grid-cols-2" : "@5xl:grid-cols-[1.5fr_1fr]"}`}>
        <GlassCard className="overflow-hidden">
          {controls}
          <div className="p-2">
            <House3D
              params={params}
              quality={graphics}
              view={view}
              autoRotate={autoRotate}
              reducedMotion={reducedMotion}
              wireframe={wireframe}
              showFoundation={showFoundation}
              showSite={showSite}
              transparentRoof={transparentRoof}
              materialMode={materialMode}
              selectedPart={selectedPart}
              onSelectPart={(part, feature, label) => {
                setSelectedPart(part);
                setPartInfo({ part, feature, label });
                notify(`${label} → linked feature ${feature}`, "info");
              }}
              onReady={setDims}
              height={compare ? 380 : 520}
            />
          </div>
          {compare && compareParams && compareRow ? (
            <>
              <div className="border-t border-[var(--border)] px-4 py-2 text-small text-[var(--text-muted)]">
                Comparison property · Id {(compareRow.Id as number) ?? "—"} · {fmtUSD(compareEstimate?.price ?? Number(compareRow.SalePrice ?? 0))}
              </div>
              <div className="p-2">
                <House3D params={{ ...compareParams, label: "comparison" }} quality={graphics} view={view} autoRotate={autoRotate} reducedMotion={reducedMotion} wireframe={wireframe} showFoundation={showFoundation} showSite={showSite} transparentRoof={transparentRoof} materialMode={materialMode} height={380} />
              </div>
            </>
          ) : null}
        </GlassCard>

        <div className="grid content-start gap-4">
          <GlassCard>
            <PanelHeader eyebrow="Live parameters" title="Structural drivers" subtitle="Adjust to regenerate geometry instantly" />
            <div className="grid gap-4 p-4">
              <Slider label="GrLivArea" value={Number(draft.GrLivArea ?? 1500)} min={400} max={5000} step={25} unit="sq ft" onChange={(v) => patchDraft({ GrLivArea: v, "1stFlrSF": Math.round(v * (Number(draft["2ndFlrSF"] ?? 0) > 0 ? 0.55 : 1)), "2ndFlrSF": Number(draft["2ndFlrSF"] ?? 0) > 0 ? Math.round(v * 0.45) : 0 })} />
              <Slider label="TotalBsmtSF" value={Number(draft.TotalBsmtSF ?? 0)} min={0} max={5000} step={25} unit="sq ft" onChange={(v) => patchDraft({ TotalBsmtSF: v })} />
              <Slider label="GarageCars" value={Number(draft.GarageCars ?? 0)} min={0} max={4} step={1} onChange={(v) => patchDraft({ GarageCars: v, GarageArea: Math.round(v * 260) })} />
              <Slider label="GarageArea" value={Number(draft.GarageArea ?? 0)} min={0} max={1400} step={10} unit="sq ft" onChange={(v) => patchDraft({ GarageArea: v })} />
              <Slider label="OverallQual" value={Number(draft.OverallQual ?? 5)} min={1} max={10} step={1} onChange={(v) => patchDraft({ OverallQual: v })} />
              <Slider label="OpenPorchSF" value={Number(draft.OpenPorchSF ?? 0)} min={0} max={500} step={5} unit="sq ft" onChange={(v) => patchDraft({ OpenPorchSF: v })} />
              <Slider label="WoodDeckSF" value={Number(draft.WoodDeckSF ?? 0)} min={0} max={800} step={10} unit="sq ft" onChange={(v) => patchDraft({ WoodDeckSF: v })} />
              <Slider label="PoolArea" value={Number(draft.PoolArea ?? 0)} min={0} max={700} step={10} unit="sq ft" onChange={(v) => patchDraft({ PoolArea: v })} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="HouseStyle">
                  <select className="input-neu" value={String(draft.HouseStyle ?? "1Story")} onChange={(e) => patchDraft({ HouseStyle: e.target.value })}>
                    {(COLUMN_MAP.HouseStyle.options ?? []).map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
                <Field label="RoofStyle">
                  <select className="input-neu" value={String(draft.RoofStyle ?? "Gable")} onChange={(e) => patchDraft({ RoofStyle: e.target.value })}>
                    {(COLUMN_MAP.RoofStyle.options ?? []).map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
                <Field label="GarageType">
                  <select className="input-neu" value={String(draft.GarageType ?? "Attchd")} onChange={(e) => patchDraft({ GarageType: e.target.value })}>
                    {(COLUMN_MAP.GarageType.options ?? []).map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Exterior1st">
                  <select className="input-neu" value={String(draft.Exterior1st ?? "VinylSd")} onChange={(e) => patchDraft({ Exterior1st: e.target.value })}>
                    {(COLUMN_MAP.Exterior1st.options ?? []).map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Fence">
                  <select className="input-neu" value={String(draft.Fence ?? "NA")} onChange={(e) => patchDraft({ Fence: e.target.value === "NA" ? null : e.target.value })}>
                    {(ORDINAL_SCALES.Fence ?? []).map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Fireplaces">
                  <select className="input-neu" value={String(draft.Fireplaces ?? 0)} onChange={(e) => patchDraft({ Fireplaces: Number(e.target.value) })}>
                    {[0, 1, 2, 3].map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="flex items-center justify-between">
                <Toggle checked={autoRotate} onChange={setAutoRotate} label="Continuous orbit" />
                <Toggle checked={showSite} onChange={setShowSite} label="Site & landscaping" />
              </div>
            </div>
          </GlassCard>

          {compare ? (
            <GlassCard>
              <PanelHeader eyebrow="Comparison" title="Choose a comparison property" subtitle="Real historical records from the training set" />
              <div className="scroll-thin grid max-h-64 gap-2 overflow-y-auto p-4 @xl:grid-cols-2">
                {comparables.data?.rows.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setCompareRow(r.row)}
                    className={`glass-sunken rounded-xl px-3 py-2 text-left transition-colors ${compareRow?.Id === r.row.Id ? "border-[var(--accent)]" : ""}`}
                  >
                    <p className="mono text-caption text-[var(--text-dim)]">Id {r.id}</p>
                    <p className="text-body font-semibold text-[var(--text)]">{fmtUSD(r.price ?? 0)}</p>
                    <p className="mono text-caption text-[var(--text-dim)]">
                      {fmtNum(Number(r.row.GrLivArea ?? 0))} sqft · Q{String(r.row.OverallQual ?? "")} · {String(r.row.YearBuilt ?? "")}
                    </p>
                  </button>
                )) ?? <Loading />}
              </div>
              {compareRow ? (
                <div className="grid gap-2 border-t border-[var(--border)] p-4">
                  <SectionTitle>Side-by-side metrics</SectionTitle>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: "Living area", a: `${fmtNum(params.grLivArea)} sq ft`, b: `${fmtNum(compareParams?.grLivArea ?? 0)} sq ft` },
                      { label: "Overall quality", a: `${params.overallQual}/10`, b: `${compareParams?.overallQual ?? 0}/10` },
                      { label: "Garage capacity", a: `${params.garageCars} cars`, b: `${compareParams?.garageCars ?? 0} cars` },
                      { label: "Construction year", a: String(params.yearBuilt), b: String(compareParams?.yearBuilt ?? "—") },
                      { label: "Estimated price", a: estimate ? fmtUSD(estimate.price) : "—", b: compareEstimate ? fmtUSD(compareEstimate.price) : fmtUSD(Number(compareRow.SalePrice ?? 0)) },
                      { label: "Roof / style", a: `${params.roofStyle} · ${params.houseStyle}`, b: `${compareParams?.roofStyle ?? ""} · ${compareParams?.houseStyle ?? ""}` },
                    ].map((row) => (
                      <div key={row.label} className="glass-sunken col-span-2 grid grid-cols-[1fr_auto_auto] items-center gap-2 rounded-xl px-3 py-1.5">
                        <span className="text-small text-[var(--text-dim)]">{row.label}</span>
                        <span className="mono text-body text-[var(--accent)]">{row.a}</span>
                        <span className="mono text-body text-[var(--copper)]">{row.b}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </GlassCard>
          ) : (
            <GlassCard>
              <PanelHeader eyebrow="Geometry read-out" title="Derived dimensions" subtitle="Computed from the feature vector using 1 sq ft = 0.0929 m²" />
              <div className="grid gap-2 p-4">
                {dims ? (
                  <>
                    <Stat label="Footprint" value={`${dims.width.toFixed(2)} × ${dims.depth.toFixed(2)} m`} hint={`${fmtNum(dims.width * dims.depth * 10.7639)} sq ft ground floor`} />
                    <Stat label="Ridge height" value={`${dims.height.toFixed(2)} m`} hint={`${dims.stories} storey(s)`} />
                    <Stat label="Enclosed volume" value={`${fmtNum(dims.volumeM3)} m³`} tone="accent" />
                  </>
                ) : (
                  <Loading label="Building geometry…" />
                )}
              </div>
            </GlassCard>
          )}

          {partInfo ? (
            <GlassCard>
              <PanelHeader eyebrow="Component inspector" title={partInfo.label} subtitle={`Linked Ames feature: ${partInfo.feature}`} />
              <div className="grid gap-2 p-4 text-body text-[var(--text-muted)]">
                <p>
                  Current value: <span className="mono text-[var(--text)]">{String(draft[partInfo.feature] ?? "NA")}</span>
                </p>
                {estimate ? (
                  <p>
                    Model contribution of <span className="mono">{partInfo.feature}</span>:{" "}
                    <span className="mono" style={{ color: (estimate.explanation.positive.find((c) => c.feature.includes(partInfo!.feature))?.priceImpact ?? 0) >= 0 ? palette.accent : palette.copper }}>
                      {fmtUSD(
                        [...estimate.explanation.positive, ...estimate.explanation.negative].find((c) => c.feature === partInfo!.feature || c.feature.startsWith(partInfo!.feature))?.priceImpact ?? 0,
                      )}
                    </span>
                  </p>
                ) : null}
                <p className="text-small leading-relaxed text-[var(--text-dim)]">
                  The rendered component is a visualization of this feature. The contribution comes from the model's attribution for the feature —
                  geometry on screen does not itself cause price.
                </p>
              </div>
            </GlassCard>
          ) : null}
        </div>
      </div>
    </div>
  );
}
