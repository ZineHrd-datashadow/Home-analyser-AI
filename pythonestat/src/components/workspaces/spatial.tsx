"use client";

/**
 * Earth Explorer + Neighborhood Explorer.
 *
 * Geographic honesty rules enforced here:
 *  - Ames city centre (42.0347, -93.6199) and the built-in gazetteer use
 *    verified public coordinates.
 *  - Neighbourhood markers are explicitly *illustrative*: the Kaggle dataset has
 *    no coordinates, so placement preserves relative size/price only.
 *  - Verified geometry can be supplied by the user through GeoJSON import.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { api, fmtNum, fmtUSD } from "@/lib/api";
import { AMES_CITY, GAZETTEER, NEIGHBORHOOD_NAMES } from "@/lib/ames/meta";
import { Badge, DataTable, DisclosureNote, EmptyState, GlassCard, Loading, NeuButton, PanelHeader, SectionTitle, Stat, useFetch } from "@/components/ui";
import { GroupedBarChart, HeatStrip, usePalette } from "@/components/charts";
import { FlatMap, Globe, type GeoLayer, type GlobeFocus, type GlobeMarker } from "@/components/three/Globe";

interface NeighborhoodsResponse {
  city: { name: string; lat: number; lon: number };
  warning: string;
  coordinateProvenance: string;
  neighborhoods: {
    code: string;
    name: string;
    records: number;
    mean: number;
    median: number;
    min: number;
    max: number;
    p25: number;
    p75: number;
    avgOverallQual: number;
    avgGrLivArea: number;
    avgYearBuilt: number;
    avgGarageCars: number;
    qualityDistribution: number[];
  }[];
  positions: { code: string; name: string; lat: number; lon: number; records: number; median: number; mean: number; illustrative: boolean }[];
}

interface NeighborhoodInsights {
  neighborhood: string | null;
  insights: {
    prices: { count: number; mean: number; median: number; min: number; max: number; p25: number; p75: number };
    byQuality: { buckets: { key: string; count: number; mean: number; median: number }[] };
    byHouseStyle: { buckets: { key: string; count: number; mean: number }[] };
    byYearDecade: { buckets: { key: string; count: number; mean: number }[] };
    correlations: { feature: string; correlation: number; n: number }[];
    priceHistogram: { bin: number; count: number }[];
  };
}

export function EarthExplorer() {
  const { graphics, reducedMotion, setContext, mapProvider, webgl, notify, setSelectedNeighborhood, selectedNeighborhood } = useStore();
  const palette = usePalette();
  const geo = useFetch<NeighborhoodsResponse>(() => api.get("data/neighborhoods"), []);
  const [mode, setMode] = useState<"globe" | "flat">("globe");
  const [layer, setLayer] = useState<"satellite" | "terrain" | "night">("satellite");
  const [autoRotate, setAutoRotate] = useState(true);
  const [showGraticule, setShowGraticule] = useState(false);
  const [showAtmosphere, setShowAtmosphere] = useState(true);
  const [showStars, setShowStars] = useState(true);
  const [focus, setFocus] = useState<GlobeFocus | null>({ lat: AMES_CITY.lat, lon: AMES_CITY.lon, distance: 2.05, key: "ames" });
  const [query, setQuery] = useState("");
  const [layers, setLayers] = useState<GeoLayer[]>([]);
  const [status, setStatus] = useState<{ texturesLoaded: boolean; message?: string; fps?: number }>({ texturesLoaded: false });
  const [selectedMarker, setSelectedMarker] = useState<GlobeMarker | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const detail = useFetch<NeighborhoodInsights>(
    () => api.get<NeighborhoodInsights>("data/insights", { neighborhood: selectedNeighborhood ?? undefined }),
    [selectedNeighborhood],
    Boolean(selectedNeighborhood),
  );

  const medians = useMemo(() => (geo.data?.neighborhoods ?? []).map((n) => n.median), [geo.data]);
  const colorScale = useMemo(() => {
    if (!medians.length) return undefined;
    return { min: Math.min(...medians), max: Math.max(...medians), label: "median price", format: (v: number) => fmtUSD(v) };
  }, [medians]);

  const markers: GlobeMarker[] = useMemo(
    () =>
      (geo.data?.positions ?? []).map((p) => ({
        id: p.code,
        name: `${p.name} (${p.code})`,
        lat: p.lat,
        lon: p.lon,
        value: p.median,
        secondary: p.records,
        illustrative: true,
        meta: { records: p.records, median: p.median },
      })),
    [geo.data],
  );

  const cityMarkers: GlobeMarker[] = useMemo(
    () => [
      { id: "ames", name: "Ames, Iowa — dataset origin", label: "Ames, Iowa", lat: AMES_CITY.lat, lon: AMES_CITY.lon },
      ...GAZETTEER.filter((c) => c.name !== "Ames").map((c) => ({ id: `city-${c.name}`, name: `${c.name}, ${c.country}`, label: c.name, lat: c.lat, lon: c.lon })),
    ],
    [],
  );

  useEffect(() => {
    api
      .get<{ layers: { id: string; name: string; geometry: unknown }[] }>("data/geo-layers")
      .then((r) => setLayers((r.layers ?? []).map((l) => ({ name: l.name, geometry: l.geometry as GeoLayer["geometry"] }))))
      .catch(() => setLayers([]));
  }, []);

  useEffect(() => {
    const nb = geo.data?.neighborhoods.find((n) => n.code === selectedNeighborhood);
    setContext({
      title: selectedMarker?.name ?? (nb ? `${nb.name} — ${nb.code}` : "Earth Explorer"),
      subtitle: selectedMarker
        ? selectedMarker.id.startsWith("city-") || selectedMarker.id === "ames"
          ? "Verified geographic reference point from the built-in gazetteer."
          : "Illustrative placement of an Ames statistical neighbourhood."
        : "Rotate, zoom and select. Geographic honesty: the dataset has no per-property coordinates.",
      items: nb
        ? [
            { label: "Records", value: fmtNum(nb.records), hint: "historical sales in this neighbourhood" },
            { label: "Average price", value: fmtUSD(nb.mean) },
            { label: "Median price", value: fmtUSD(nb.median) },
            { label: "IQR", value: `${fmtUSD(nb.p25)} – ${fmtUSD(nb.p75)}`, hint: `range ${fmtUSD(nb.min)} – ${fmtUSD(nb.max)}` },
            { label: "Avg OverallQual", value: nb.avgOverallQual.toFixed(2) },
            { label: "Avg GrLivArea", value: `${fmtNum(nb.avgGrLivArea)} sq ft` },
            { label: "Avg YearBuilt", value: nb.avgYearBuilt.toFixed(1) },
            { label: "Avg GarageCars", value: nb.avgGarageCars.toFixed(2) },
          ]
        : [
            { label: "Camera target", value: focus ? `${focus.lat.toFixed(4)}, ${focus.lon.toFixed(4)}` : "—" },
            { label: "Markers", value: fmtNum(markers.length), hint: "illustrative neighbourhood centroids" },
            { label: "Gazetteer", value: fmtNum(cityMarkers.length), hint: "verified city coordinates" },
            { label: "Renderer", value: webgl ? (mode === "globe" ? "WebGL globe" : "MapLibre 2D") : "2D fallback (no WebGL)", hint: status.fps ? `${status.fps} fps` : undefined },
          ],
      notes: [
        geo.data?.warning ?? "Neighbourhood markers are illustrative, not real locations.",
        status.message ? `Renderer notice: ${status.message}` : status.texturesLoaded ? "Blue Marble / night-lights textures loaded from CDN." : "Waiting for map textures…",
      ],
      children: nb ? (
        <div>
          <SectionTitle>Property quality distribution</SectionTitle>
          <div className="grid grid-cols-10 gap-1">
            {nb.qualityDistribution.map((c, i) => (
              <div key={i} className="glass-sunken rounded px-1 py-1 text-center">
                <p className="mono text-caption text-[var(--text-dim)]">Q{i + 1}</p>
                <p className="mono text-small text-[var(--text)]">{c}</p>
              </div>
            ))}
          </div>
          {detail.data ? (
            <>
              <SectionTitle>Most relevant characteristics</SectionTitle>
              <div className="grid gap-1.5">
                {detail.data.insights.correlations.slice(0, 6).map((c) => (
                  <div key={c.feature} className="flex items-center justify-between gap-2 text-small">
                    <span className="text-[var(--text-muted)]">{c.feature}</span>
                    <span className="mono" style={{ color: c.correlation >= 0 ? palette.accent : palette.copper }}>
                      r = {c.correlation.toFixed(3)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </div>
      ) : undefined,
      actions: [
        { label: "Ames, Iowa", tone: "accent", onClick: () => setFocus({ lat: AMES_CITY.lat, lon: AMES_CITY.lon, distance: 2.05, key: `ames-${Date.now()}` }) },
        { label: "Whole Earth", onClick: () => setFocus({ lat: 20, lon: 0, distance: 3.6, key: `earth-${Date.now()}` }) },
        { label: mode === "globe" ? "Flat map" : "Globe", onClick: () => setMode(mode === "globe" ? "flat" : "globe") },
      ],
    });
  }, [setContext, selectedMarker, selectedNeighborhood, geo.data, focus, markers.length, cityMarkers.length, webgl, mode, status, detail.data, palette]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const coordMatch = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordMatch) return [{ name: `Coordinates ${coordMatch[1]}, ${coordMatch[2]}`, lat: Number(coordMatch[1]), lon: Number(coordMatch[2]), id: "coord" }];
    return GAZETTEER.filter((c) => `${c.name} ${c.country}`.toLowerCase().includes(q))
      .map((c) => ({ name: `${c.name}, ${c.country}`, lat: c.lat, lon: c.lon, id: `s-${c.name}` }))
      .concat(
        (geo.data?.neighborhoods ?? [])
          .filter((nb) => `${nb.name} ${nb.code}`.toLowerCase().includes(q))
          .map((nb) => {
            const pos = geo.data?.positions.find((p) => p.code === nb.code);
            return { name: `${nb.name} (illustrative)`, lat: pos?.lat ?? AMES_CITY.lat, lon: pos?.lon ?? AMES_CITY.lon, id: nb.code };
          }),
      )
      .slice(0, 8);
  }, [query, geo.data]);

  const onGeoFile = async (file: File) => {
    try {
      const text = await file.text();
      const json = JSON.parse(text) as Record<string, unknown>;
      await api.post("data/geo-layer", { name: file.name.replace(/\.geojson$|\.json$/i, ""), geojson: json, provenance: "user-import" });
      const r = await api.get<{ layers: { name: string; geometry: unknown }[] }>("data/geo-layers");
      setLayers((r.layers ?? []).map((l) => ({ name: l.name, geometry: l.geometry as GeoLayer["geometry"] })));
      notify(`GeoJSON layer "${file.name}" imported — rendered as verified geometry.`, "success");
    } catch (err) {
      notify(`GeoJSON import failed: ${(err as Error).message}`, "error");
    }
  };

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Earth Explorer</p>
          <h1 className="page-title">Interactive 3D Earth & Ames workspace</h1>
          <p className="page-lede">
            Day/night shaded globe with atmospheric scattering, verified city gazetteer and neighbourhood-level statistics for Ames, Iowa.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["satellite", "terrain", "night"] as const).map((l) => (
            <NeuButton key={l} size="sm" active={layer === l} onClick={() => setLayer(l)}>
              {l}
            </NeuButton>
          ))}
          <NeuButton size="sm" tone="accent" active={mode === "flat"} onClick={() => setMode(mode === "globe" ? "flat" : "globe")}>
            {mode === "globe" ? "Flat map" : "3D globe"}
          </NeuButton>
        </div>
      </div>

      <DisclosureNote>
        <strong className="text-[var(--copper)]">Geographic honesty:</strong> {geo.data?.warning ?? "The Kaggle Ames dataset contains no GPS coordinates. Neighbourhood markers are illustrative placements around the verified Ames city centre — never presented as real property locations. Import GeoJSON to display verified boundaries."}
      </DisclosureNote>

      <div className="grid gap-4 @5xl:grid-cols-[1fr_320px]">
        <GlassCard className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-2.5">
            <div className="neu-inset relative flex items-center gap-2 rounded-xl px-3 py-1.5">
              <span className="text-ui text-[var(--text-dim)]">⌕</span>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search city or lat, lon…" className="w-52 bg-transparent text-body text-[var(--text)] outline-none placeholder:text-[var(--text-dim)]" />
              {searchResults.length ? (
                <div className="glass-strong popover-solid absolute left-0 top-full z-30 mt-2 w-72 rounded-xl p-1.5">
                  {searchResults.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setFocus({ lat: r.lat, lon: r.lon, distance: r.id === "coord" ? 1.7 : 2.0, key: `${r.id}-${Date.now()}` });
                        setQuery("");
                        const nbCode = (geo.data?.neighborhoods ?? []).find((nb) => nb.name.toLowerCase() === r.name.split(" (")[0].toLowerCase())?.code;
                        if (nbCode) {
                          setSelectedNeighborhood(nbCode);
                          setSelectedMarker({ id: nbCode, name: r.name, lat: r.lat, lon: r.lon });
                        }
                      }}
                      className="block w-full rounded-lg px-2.5 py-1.5 text-left text-small text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
                    >
                      {r.name} <span className="mono text-caption text-[var(--text-dim)]">{r.lat.toFixed(3)}, {r.lon.toFixed(3)}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <NeuButton size="sm" onClick={() => setAutoRotate((v) => !v)} active={autoRotate}>
              Auto-rotate
            </NeuButton>
            <NeuButton size="sm" onClick={() => setShowGraticule((v) => !v)} active={showGraticule}>
              Graticule
            </NeuButton>
            <NeuButton size="sm" onClick={() => setShowAtmosphere((v) => !v)} active={showAtmosphere}>
              Atmosphere
            </NeuButton>
            <NeuButton size="sm" onClick={() => setShowStars((v) => !v)} active={showStars}>
              Stars
            </NeuButton>
            <input ref={fileRef} type="file" accept=".json,.geojson,application/geo+json" className="hidden" onChange={(e) => e.target.files?.[0] && void onGeoFile(e.target.files[0])} />
            <NeuButton size="sm" tone="copper" onClick={() => fileRef.current?.click()}>
              Import GeoJSON
            </NeuButton>
            <span className="ml-auto flex items-center gap-2 text-caption text-[var(--text-dim)]">
              <span className={`h-1.5 w-1.5 rounded-full ${status.texturesLoaded ? "bg-[var(--success)]" : "bg-[var(--warning)] pulse-dot"}`} />
              {status.texturesLoaded ? "textures online" : "procedural fallback"}
              {status.fps ? ` · ${status.fps} fps` : ""} · {graphics} quality
            </span>
          </div>
          <div style={{ height: 560 }}>
            {geo.loading ? (
              <div className="grid h-full place-items-center">
                <Loading label="Loading geographic layers…" />
              </div>
            ) : webgl && mode === "globe" ? (
              <Globe
                markers={markers}
                cityMarkers={cityMarkers}
                selectedId={selectedMarker?.id ?? null}
                onSelect={(m) => {
                  setSelectedMarker(m);
                  setFocus({ lat: m.lat, lon: m.lon, distance: 1.9, key: `${m.id}-${Date.now()}` });
                  const isNb = markers.some((x) => x.id === m.id);
                  setSelectedNeighborhood(isNb ? m.id : null);
                }}
                focus={focus}
                quality={graphics}
                autoRotate={autoRotate}
                showGraticule={showGraticule}
                showAtmosphere={showAtmosphere}
                showStars={showStars}
                layer={layer}
                geojson={layers}
                reducedMotion={reducedMotion}
                onStatus={setStatus}
                colorScale={colorScale}
              />
            ) : (
              <FlatMap
                markers={markers}
                selectedId={selectedMarker?.id ?? null}
                onSelect={(m) => {
                  setSelectedMarker(m);
                  setSelectedNeighborhood(markers.some((x) => x.id === m.id) ? m.id : null);
                }}
                center={focus ? { lat: focus.lat, lon: focus.lon } : { lat: AMES_CITY.lat, lon: AMES_CITY.lon }}
                zoom={focus?.distance && focus.distance < 2.3 ? 11 : 2}
                provider={mapProvider}
                geojson={layers}
              />
            )}
          </div>
          {layers.length ? (
            <div className="flex flex-wrap gap-2 border-t border-[var(--border)] px-4 py-2.5">
              <span className="eyebrow self-center">Verified geometry layers:</span>
              {layers.map((l) => (
                <Badge key={l.name} tone="accent">
                  {l.name}
                </Badge>
              ))}
            </div>
          ) : null}
        </GlassCard>

        <div className="grid content-start gap-4">
          <GlassCard>
            <PanelHeader eyebrow="Ames workspace" title="Neighbourhood statistics" subtitle="Ranked by median historical SalePrice" />
            <div className="scroll-thin max-h-[300px] overflow-y-auto p-3">
              {geo.data?.neighborhoods.map((nb) => (
                <button
                  key={nb.code}
                  type="button"
                  onClick={() => {
                    setSelectedNeighborhood(nb.code);
                    const pos = geo.data?.positions.find((p) => p.code === nb.code);
                    setSelectedMarker({ id: nb.code, name: `${nb.name} (${nb.code})`, lat: pos?.lat ?? AMES_CITY.lat, lon: pos?.lon ?? AMES_CITY.lon, value: nb.median, illustrative: true });
                    if (pos) setFocus({ lat: pos.lat, lon: pos.lon, distance: 1.75, key: `${nb.code}-${Date.now()}` });
                  }}
                  className={`mb-1.5 flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors ${selectedNeighborhood === nb.code ? "bg-[var(--surface-strong)] text-[var(--accent)]" : "text-[var(--text-muted)] hover:bg-[var(--surface)]"}`}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-body font-medium">{NEIGHBORHOOD_NAMES[nb.code] ?? nb.name}</span>
                    <span className="mono block text-caption text-[var(--text-dim)]">
                      {nb.code} · n={nb.records}
                    </span>
                  </span>
                  <span className="mono shrink-0 text-body text-[var(--text)]">{fmtUSD(nb.median)}</span>
                </button>
              ))}
            </div>
          </GlassCard>

          {selectedNeighborhood && detail.data ? (
            <GlassCard>
              <PanelHeader eyebrow="Region detail" title={NEIGHBORHOOD_NAMES[selectedNeighborhood] ?? selectedNeighborhood} subtitle="Computed from the actual records of this neighbourhood" />
              <div className="grid gap-3 p-4">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Records" value={fmtNum(detail.data.insights.prices.count)} />
                  <Stat label="Median" value={fmtUSD(detail.data.insights.prices.median)} tone="accent" />
                </div>
                <div>
                  <SectionTitle>Price by OverallQual</SectionTitle>
                  <GroupedBarChart
                    data={detail.data.insights.byQuality.buckets.map((b) => ({ q: `Q${b.key}`, mean: b.mean, count: b.count }))}
                    xKey="q"
                    series={[{ key: "mean", name: "mean price" }]}
                    height={160}
                  />
                </div>
                <div>
                  <SectionTitle>Construction decades</SectionTitle>
                  <GroupedBarChart data={detail.data.insights.byYearDecade.buckets.map((b) => ({ decade: b.key, mean: b.mean }))} xKey="decade" series={[{ key: "mean", name: "mean price", color: palette.copper }]} height={150} />
                </div>
              </div>
            </GlassCard>
          ) : (
            <EmptyState title="Select a region" message="Click any neighbourhood marker on the globe (or a row in the list) to open its floating glass intelligence panel." />
          )}
        </div>
      </div>
    </div>
  );
}

export function NeighborhoodExplorer() {
  const { selectedNeighborhood, setSelectedNeighborhood, setContext, setWorkspace, patchDraft, notify } = useStore();
  const palette = usePalette();
  const geo = useFetch<NeighborhoodsResponse>(() => api.get("data/neighborhoods"), []);
  const [compare, setCompare] = useState<string[]>([]);
  const [minRecords, setMinRecords] = useState(0);
  const [view3d, setView3d] = useState(false);

  const rows = useMemo(() => (geo.data?.neighborhoods ?? []).filter((n) => n.records >= minRecords), [geo.data, minRecords]);
  const compared = rows.filter((r) => compare.includes(r.code));

  useEffect(() => {
    const nb = geo.data?.neighborhoods.find((n) => n.code === selectedNeighborhood);
    setContext({
      title: nb ? `${nb.name} — analysis` : "Neighborhood Explorer",
      subtitle: "Historical Ames neighbourhood statistics with 2D/3D viewing modes and side-by-side comparison.",
      items: nb
        ? [
            { label: "Records", value: fmtNum(nb.records) },
            { label: "Median", value: fmtUSD(nb.median) },
            { label: "Mean", value: fmtUSD(nb.mean) },
            { label: "Std deviation", value: fmtUSD(nb.p75 - nb.p25), hint: "IQR spread" },
            { label: "Avg quality", value: nb.avgOverallQual.toFixed(2), hint: "OverallQual 1–10" },
            { label: "Avg living area", value: `${fmtNum(nb.avgGrLivArea)} sq ft` },
            { label: "Avg year built", value: nb.avgYearBuilt.toFixed(0) },
            { label: "Avg garage", value: `${nb.avgGarageCars.toFixed(2)} cars` },
          ]
        : [
            { label: "Neighbourhoods", value: fmtNum(geo.data?.neighborhoods.length ?? 0) },
            { label: "Records", value: fmtNum((geo.data?.neighborhoods ?? []).reduce((a, n) => a + n.records, 0)) },
            { label: "Comparing", value: compare.length ? compare.join(", ") : "none selected" },
          ],
      notes: [
        "Neighbourhoods are statistical regions from the dataset. No boundary geometry is shipped because none is verifiable from the source; import GeoJSON in Earth Explorer for verified shapes.",
        "Selecting a neighbourhood also filters Market Insights and pre-fills the Property Valuation studio.",
      ],
      actions: nb
        ? [
            { label: "Valuate in this area", tone: "accent", onClick: () => { patchDraft({ Neighborhood: nb.code }); setWorkspace("valuation"); notify(`Valuation studio pre-filled with Neighborhood = ${nb.code}`, "info"); } },
            { label: "Market insights", onClick: () => setWorkspace("insights") },
          ]
        : [{ label: "Open Earth Explorer", tone: "accent", onClick: () => setWorkspace("earth") }],
    });
  }, [setContext, selectedNeighborhood, geo.data, compare, patchDraft, setWorkspace, notify]);

  const toggleCompare = (code: string) =>
    setCompare((c) => (c.includes(code) ? c.filter((x) => x !== code) : c.length >= 3 ? [...c.slice(1), code] : [...c, code]));

  if (geo.loading) return <Loading label="Aggregating neighbourhood statistics…" />;

  return (
    <div className="grid gap-4">
      <div className="page-header">
        <div>
          <p className="eyebrow">Neighborhood Explorer</p>
          <h1 className="page-title">Geographic real estate analysis</h1>
          <p className="page-lede">
            {fmtNum(rows.length)} Ames neighbourhoods · {fmtNum(rows.reduce((a, n) => a + n.records, 0))} historical sales · price heat mapping, filtering and comparison.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-small text-[var(--text-muted)]">
            min records
            <input type="number" min={0} value={minRecords} onChange={(e) => setMinRecords(Math.max(0, Number(e.target.value)))} className="input-neu w-20 py-1" />
          </label>
          <NeuButton size="sm" active={view3d} onClick={() => setView3d((v) => !v)}>
            {view3d ? "3D view: on" : "3D view: off"}
          </NeuButton>
        </div>
      </div>

      <GlassCard>
        <PanelHeader eyebrow="Heat map" title="Median price by neighbourhood" subtitle="Colour intensity encodes median historical SalePrice — a statistical heat map, not a geographic one (no verified geometry available)" />
        <div className="p-4">
          <HeatStrip values={rows.map((r) => r.median)} labels={rows.map((r) => r.code)} />
        </div>
      </GlassCard>

      {view3d ? (
        <GlassCard className="overflow-hidden">
          <PanelHeader eyebrow="3D mode" title="Spatial distribution" subtitle="Illustrative placement around the verified Ames city centre; marker size = record count" right={<Badge tone="warning">illustrative geometry</Badge>} />
          <div style={{ height: 380 }}>
            <Globe
              markers={(geo.data?.positions ?? []).map((p) => ({ id: p.code, name: p.name, lat: p.lat, lon: p.lon, value: p.median, illustrative: true }))}
              cityMarkers={[{ id: "ames", name: "Ames, Iowa", lat: AMES_CITY.lat, lon: AMES_CITY.lon }]}
              selectedId={selectedNeighborhood}
              onSelect={(m) => setSelectedNeighborhood(m.id)}
              focus={{ lat: AMES_CITY.lat, lon: AMES_CITY.lon, distance: 1.6, key: "ames-nb" }}
              quality="balanced"
              autoRotate
              showGraticule={false}
              showAtmosphere
              showStars={false}
              layer="satellite"
              geojson={[]}
              colorScale={{ min: Math.min(...rows.map((r) => r.median)), max: Math.max(...rows.map((r) => r.median)), label: "median", format: (v) => fmtUSD(v) }}
            />
          </div>
        </GlassCard>
      ) : null}

      <div className="grid gap-4 @5xl:grid-cols-[1.35fr_1fr]">
        <GlassCard>
          <PanelHeader eyebrow="Table" title="Neighbourhood statistics" subtitle="Click a row to focus · checkbox compares up to three regions" />
          <DataTable
            maxHeight={460}
            rows={rows as unknown as Record<string, unknown>[]}
            onRowClick={(r) => setSelectedNeighborhood(String(r.code))}
            columns={[
              {
                key: "cmp",
                label: "cmp",
                render: (r) => (
                  <input type="checkbox" checked={compare.includes(String(r.code))} onChange={() => toggleCompare(String(r.code))} onClick={(e) => e.stopPropagation()} className="accent-[var(--accent)]" />
                ),
              },
              { key: "code", label: "code", render: (r) => <span className="mono text-[var(--text)]">{String(r.code)}</span> },
              { key: "name", label: "neighbourhood", render: (r) => <span className="text-[var(--text)]">{String(r.name)}</span> },
              { key: "records", label: "n", align: "right", render: (r) => fmtNum(Number(r.records)) },
              { key: "median", label: "median", align: "right", render: (r) => <span className="text-[var(--accent)]">{fmtUSD(Number(r.median))}</span> },
              { key: "mean", label: "mean", align: "right", render: (r) => fmtUSD(Number(r.mean)) },
              { key: "avgOverallQual", label: "qual", align: "right", render: (r) => Number(r.avgOverallQual).toFixed(2) },
              { key: "avgGrLivArea", label: "GrLivArea", align: "right", render: (r) => fmtNum(Number(r.avgGrLivArea)) },
              { key: "avgYearBuilt", label: "built", align: "right", render: (r) => Number(r.avgYearBuilt).toFixed(0) },
            ]}
          />
        </GlassCard>

        <div className="grid content-start gap-4">
          {compared.length ? (
            <GlassCard>
              <PanelHeader eyebrow="Comparison" title={`${compared.length} neighbourhoods side by side`} subtitle="Identical metric definitions, identical historical period" />
              <div className="p-4">
                <GroupedBarChart
                  data={compared.map((c) => ({ name: c.code, median: c.median, mean: c.mean }))}
                  xKey="name"
                  series={[
                    { key: "median", name: "median", color: palette.accent },
                    { key: "mean", name: "mean", color: palette.copper },
                  ]}
                  height={200}
                />
                <div className="mt-3 grid gap-2">
                  {compared.map((c) => (
                    <div key={c.code} className="glass-sunken rounded-xl px-3 py-2">
                      <p className="text-body font-semibold text-[var(--text)]">{c.name}</p>
                      <p className="mono mt-0.5 text-small text-[var(--text-dim)]">
                        n={c.records} · qual {c.avgOverallQual.toFixed(2)} · {fmtNum(c.avgGrLivArea)} sqft · built {c.avgYearBuilt.toFixed(0)} · garage {c.avgGarageCars.toFixed(1)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </GlassCard>
          ) : (
            <EmptyState title="No comparison selected" message="Tick up to three neighbourhoods in the table to compare price distributions and characteristics." />
          )}

          {selectedNeighborhood ? (
            <GlassCard>
              <PanelHeader eyebrow="Distribution" title={`${NEIGHBORHOOD_NAMES[selectedNeighborhood] ?? selectedNeighborhood} quality mix`} />
              <div className="p-4">
                <GroupedBarChart
                  data={(geo.data?.neighborhoods.find((n) => n.code === selectedNeighborhood)?.qualityDistribution ?? []).map((c, i) => ({ q: `Q${i + 1}`, count: c }))}
                  xKey="q"
                  series={[{ key: "count", name: "records", color: palette.info }]}
                  money={false}
                  height={180}
                />
              </div>
            </GlassCard>
          ) : null}

          <DisclosureNote>
            Neighbourhood long names come from the documentation accompanying the Ames Housing study. Boundaries and coordinates are not part of the
            dataset; the platform therefore renders statistics and clearly-labelled illustrative placement instead of inventing geography.
          </DisclosureNote>
        </div>
      </div>
    </div>
  );
}
