/** Typed client for the ESTATIQ AI API surface. */

export type WorkspaceId =
  | "command"
  | "earth"
  | "valuation"
  | "house"
  | "neighborhood"
  | "lab"
  | "data"
  | "diagnostics"
  | "xai"
  | "insights"
  | "experiments"
  | "kaggle"
  | "cloud"
  | "settings";

export type WorkspaceGroupId = "overview" | "explore" | "property" | "data" | "modeling" | "platform";

/** Navigation groups, in sidebar order. */
export const WORKSPACE_GROUPS: { id: WorkspaceGroupId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "explore", label: "Explore" },
  { id: "property", label: "Property" },
  { id: "data", label: "Data" },
  { id: "modeling", label: "Modeling" },
  { id: "platform", label: "Platform" },
];

export const WORKSPACES: { id: WorkspaceId; label: string; hint: string; group: WorkspaceGroupId }[] = [
  { id: "command", label: "Command Center", hint: "Executive overview", group: "overview" },
  { id: "earth", label: "Earth Explorer", hint: "Interactive 3D globe", group: "explore" },
  { id: "valuation", label: "Property Valuation", hint: "Price estimate and what-if", group: "property" },
  { id: "house", label: "3D House Studio", hint: "Procedural 3D property model", group: "property" },
  { id: "neighborhood", label: "Neighborhood Explorer", hint: "Geographic analysis", group: "explore" },
  { id: "lab", label: "Model Laboratory", hint: "Train, validate and tune models", group: "modeling" },
  { id: "data", label: "Data Intelligence", hint: "Import, profile and browse", group: "data" },
  { id: "diagnostics", label: "AI Diagnostics", hint: "Data and model findings", group: "data" },
  { id: "xai", label: "Explainable AI", hint: "Why a price was predicted", group: "modeling" },
  { id: "insights", label: "Market Insights", hint: "Historical Ames analytics", group: "explore" },
  { id: "experiments", label: "Experiment Center", hint: "Run history and comparison", group: "modeling" },
  { id: "kaggle", label: "Kaggle Studio", hint: "Submission generator", group: "modeling" },
  { id: "cloud", label: "Cloud Workspace", hint: "Projects and synchronization", group: "platform" },
  { id: "settings", label: "Settings", hint: "Theme, graphics, providers", group: "platform" },
];

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
}

export interface Bootstrap {
  signedIn: boolean;
  user: SessionUser | null;
  projectId: string;
  theme: string;
  preferences: Record<string, unknown>;
  hasDataset: boolean;
  dataset: { name: string; rows: number; columns: number; testRows: number; origin: string };
  datasets: { name: string; split: string; rowCount: number; columnCount: number; createdAt: string; source: string }[];
  activeModel: { algorithm: string; label: string; rmsle: number; r2: number; createdAt: string } | null;
  priceStats: { min: number; max: number; mean: number; median: number };
  appliedRepairs: { operation: string; params?: Record<string, unknown> }[];
}

export interface NeighborhoodStat {
  code: string;
  name: string;
  records: number;
  count: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  p25: number;
  p75: number;
  std: number;
  avgOverallQual: number;
  avgGrLivArea: number;
  avgYearBuilt: number;
  avgGarageCars: number;
  qualityDistribution: number[];
}

export interface NeighborhoodPosition {
  code: string;
  name: string;
  lat: number;
  lon: number;
  records: number;
  median: number;
  mean: number;
  illustrative: boolean;
}

export interface Finding {
  id: string;
  scope: "dataset" | "model";
  severity: "critical" | "high" | "medium" | "low" | "info";
  category: string;
  title: string;
  description: string;
  evidence: Record<string, unknown>;
  affectedFeatures: string[];
  recommendation: string;
  repairable: boolean;
  repair?: { operation: string; params?: Record<string, unknown> };
}

export interface Contribution {
  feature: string;
  value: number;
  priceImpact: number;
  direction: "positive" | "negative";
  method: string;
  featureValue: number | string | null;
}

export interface PredictionResponse {
  price: number;
  low: number;
  high: number;
  intervalCoverage: number;
  model: { algorithm: string; label: string; rmsle: number; trainedAt: string };
  predictedAt: string;
  explanation: { baselinePrice: number; method: string; note: string; positive: Contribution[]; negative: Contribution[] };
  similar: { id: number; price: number | null; distance: number; neighborhood: string | null; grLivArea: number; overallQual: number; yearBuilt: number; garageCars: number }[];
  advisories: { severity: string; title: string }[];
}

export interface Metrics {
  algorithm: string;
  rmsle: number;
  maeLog: number;
  r2Log: number;
  maePrice: number;
  rmsePrice: number;
  foldScores: number[];
  cvStd: number;
  trainMs: number;
  inferMsPerRow: number;
  nFeatures: number;
  nRows: number;
  params: Record<string, unknown>;
}

export interface CompareRow {
  algorithm: string;
  label: string;
  family: string;
  rmsle: number | null;
  foldScores: number[];
  cvStd: number;
  durationMs: number;
  params: Record<string, unknown>;
  status: string;
}

export interface ExperimentRow {
  id: string;
  name: string;
  algorithm: string;
  parameters: Record<string, unknown>;
  features: Record<string, unknown>;
  metrics: Record<string, unknown>;
  validation: Record<string, unknown>;
  status: string;
  durationMs: number;
  modelId: string | null;
  createdAt: string;
}

export interface ModelRow {
  id: string;
  name: string;
  algorithm: string;
  isActive: boolean;
  version: number;
  metrics: Metrics;
  configuration: Record<string, unknown>;
  createdAt: string;
}

export interface EngineeredFeatureInfo {
  key: string;
  label: string;
  group: string;
  formula: string;
  rationale: string;
  enabledByDefault: boolean;
}

export interface ModelPreset {
  id: string;
  label: string;
  family: string;
  description: string;
  defaults: Record<string, unknown>;
  cost: number;
  searchSpace?: Record<string, { type: string; low?: number; high?: number; log?: boolean; choices?: (string | number)[] }>;
}

export interface AnomalyRow {
  id: number;
  score: number;
  category: "data-entry" | "unusual-property" | "model-error" | "out-of-distribution";
  reasons: string[];
  features: { name: string; value: number | string | null; note: string }[];
  residualLog?: number;
  price?: number | null;
  neighborhood?: string | null;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const message = (data as { error?: string })?.error ?? `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export const api = {
  get: <T,>(path: string, params?: Record<string, string | number | boolean | undefined | null>) => {
    const q = params
      ? "?" +
        Object.entries(params)
          .filter(([, v]) => v !== undefined && v !== null && v !== "")
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
          .join("&")
      : "";
    return request<T>(`/api/${path}${q}`);
  },
  post: <T,>(path: string, body?: unknown) => request<T>(`/api/${path}`, { method: "POST", body: JSON.stringify(body ?? {}) }),
};

export function downloadText(filename: string, text: string, mime = "text/csv") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const fmtUSD = (v: number, digits = 0) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits }).format(Number.isFinite(v) ? v : 0);
export const fmtNum = (v: number, digits = 0) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(Number.isFinite(v) ? v : 0);
export const fmtPct = (v: number, digits = 1) => `${(Number.isFinite(v) ? v : 0).toFixed(digits)}%`;
export const fmtRmsle = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toFixed(4));
export const fmtDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
