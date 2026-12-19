"use client";

import { useEffect, useState } from "react";
import { Landing, type LandingStats } from "@/components/landing/Landing";
import { api } from "@/lib/api";

const EMPTY: LandingStats = {
  trainRows: 0, testRows: 0, explanatoryVariables: 0, neighborhoods: 0, missingPct: 0,
  medianPrice: 0, p25: 0, p75: 0, minPrice: 0, maxPrice: 0, priceBins: Array(16).fill(0), model: null, benchmarks: [],
};

export default function HomePage() {
  const [stats, setStats] = useState<LandingStats>(EMPTY);
  useEffect(() => {
    let live = true;
    Promise.all([
      api.get<any>("data/bootstrap"),
      api.get<any>("data/profile"),
      api.get<any>("data/insights"),
      api.get<any>("ml/experiments"),
      api.get<any>("ml/presets"),
    ]).then(([boot, profile, insights, exp, presets]) => {
      if (!live) return;
      const prices = profile?.summary?.prices ?? {};
      const rows = exp?.experiments ?? [];
      const best = new Map<string, any>();
      for (const e of rows) {
        const rmsle = Number(e?.metrics?.rmsle);
        const folds = Array.isArray(e?.validation?.foldScores) ? e.validation.foldScores.length : 0;
        if (e.status !== "completed" || !Number.isFinite(rmsle) || rmsle <= 0 || folds < 2) continue;
        if (!best.has(e.algorithm) || best.get(e.algorithm).rmsle > rmsle) best.set(e.algorithm, { e, rmsle, folds });
      }
      const presetMap = new Map((presets?.presets ?? []).map((p: any) => [p.id, p]));
      const benchmarks = [...best.entries()].map(([algorithm, v]: any) => {
        const p: any = presetMap.get(algorithm);
        return { algorithm, label: p?.label ?? algorithm, family: p?.family ?? "model", rmsle: v.rmsle,
          cvStd: Number.isFinite(Number(v.e.metrics?.cvStd)) ? Number(v.e.metrics.cvStd) : null,
          folds: v.folds, measuredOn: String(v.e.createdAt ?? "").slice(0, 10) };
      }).sort((a, b) => a.rmsle - b.rmsle);
      const nb = insights?.insights?.byNeighborhood ?? [];
      setStats({
        trainRows: boot?.dataset?.rows ?? 0, testRows: boot?.dataset?.testRows ?? 0,
        explanatoryVariables: Math.max(0, (boot?.dataset?.columns ?? 0) - 2), neighborhoods: nb.length,
        missingPct: profile?.summary?.missingPct ?? 0,
        medianPrice: prices.median ?? boot?.priceStats?.median ?? 0, p25: prices.p25 ?? 0, p75: prices.p75 ?? 0,
        minPrice: prices.min ?? boot?.priceStats?.min ?? 0, maxPrice: prices.max ?? boot?.priceStats?.max ?? 0,
        priceBins: (insights?.insights?.priceHistogram ?? []).map((x: any) => x.count).slice(0, 16),
        model: boot?.activeModel ? { label: boot.activeModel.label, rmsle: boot.activeModel.rmsle, r2: boot.activeModel.r2, folds: 5 } : null,
        benchmarks,
      });
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return <Landing stats={stats} />;
}
