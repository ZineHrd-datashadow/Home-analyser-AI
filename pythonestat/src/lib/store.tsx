"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { WORKSPACES, api, type Bootstrap, type NeighborhoodStat, type SessionUser, type WorkspaceId } from "./api";
import type { AmesRow } from "@/lib/types";

export interface ContextItem {
  label: string;
  value: string | number;
  hint?: string;
}

export interface ContextPanelState {
  title: string;
  subtitle?: string;
  items: ContextItem[];
  notes?: string[];
  actions?: { label: string; onClick: () => void; tone?: "accent" | "neutral" }[];
  children?: ReactNode;
}

export interface Toast {
  id: number;
  tone: "success" | "error" | "info";
  message: string;
}

export type GraphicsQuality = "low" | "balanced" | "high";

interface Store {
  workspace: WorkspaceId;
  setWorkspace: (w: WorkspaceId) => void;
  theme: "dark" | "light";
  setTheme: (t: "dark" | "light") => void;
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;
  graphics: GraphicsQuality;
  setGraphics: (g: GraphicsQuality) => void;
  mapProvider: string;
  setMapProvider: (v: string) => void;
  panelOpen: boolean;
  setPanelOpen: (v: boolean) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  context: ContextPanelState;
  setContext: (c: ContextPanelState) => void;
  bootstrap: Bootstrap | null;
  refreshBootstrap: () => Promise<void>;
  user: SessionUser | null;
  setUser: (u: SessionUser | null) => void;
  neighborhoods: NeighborhoodStat[];
  selectedNeighborhood: string | null;
  setSelectedNeighborhood: (n: string | null) => void;
  draft: AmesRow;
  setDraft: (r: AmesRow) => void;
  patchDraft: (patch: Record<string, string | number | null>) => void;
  selectedRecordId: number | null;
  setSelectedRecordId: (id: number | null) => void;
  toasts: Toast[];
  notify: (message: string, tone?: Toast["tone"]) => void;
  dismissToast: (id: number) => void;
  globalQuery: string;
  setGlobalQuery: (q: string) => void;
  webgl: boolean;
}

const DEFAULT_DRAFT: AmesRow = {
  MSSubClass: "60",
  MSZoning: "RL",
  Neighborhood: "CollgCr",
  BldgType: "1Fam",
  HouseStyle: "2Story",
  OverallQual: 7,
  OverallCond: 5,
  LotArea: 9000,
  LotFrontage: 70,
  GrLivArea: 1700,
  TotalBsmtSF: 850,
  "1stFlrSF": 900,
  "2ndFlrSF": 800,
  BedroomAbvGr: 3,
  FullBath: 2,
  HalfBath: 1,
  KitchenAbvGr: 1,
  KitchenQual: "TA",
  TotRmsAbvGrd: 7,
  Fireplaces: 1,
  YearBuilt: 1998,
  YearRemodAdd: 1998,
  ExterQual: "TA",
  ExterCond: "TA",
  RoofStyle: "Gable",
  Exterior1st: "VinylSd",
  Foundation: "PConc",
  GarageCars: 2,
  GarageArea: 550,
  GarageYrBlt: 1998,
  GarageType: "Attchd",
  GarageFinish: "RFn",
  WoodDeckSF: 0,
  OpenPorchSF: 45,
  EnclosedPorch: 0,
  "3SsnPorch": 0,
  ScreenPorch: 0,
  PoolArea: 0,
  Fence: null,
  BsmtQual: "TA",
  BsmtCond: "TA",
  BsmtExposure: "No",
  BsmtFinType1: "Unf",
  BsmtFinSF1: 0,
  BsmtFinType2: "Unf",
  BsmtFinSF2: 0,
  BsmtUnfSF: 850,
  BsmtFullBath: 0,
  BsmtHalfBath: 0,
  HeatingQC: "TA",
  CentralAir: "Y",
  Functional: "Typ",
  LandContour: "Lvl",
  Street: "Pave",
  Utilities: "AllPub",
  Condition1: "Norm",
  Condition2: "Norm",
  Electrical: "SBrkr",
  Heating: "GasA",
  GarageQual: "TA",
  GarageCond: "TA",
  MasVnrType: "None",
  MasVnrArea: 0,
  MiscVal: 0,
  LotConfig: "Inside",
  LotShape: "Reg",
  LandSlope: "Gtl",
  PavedDrive: "Y",
  SaleCondition: "Normal",
  SaleType: "WD",
  MoSold: 6,
  YrSold: 2008,
};

const EMPTY_CONTEXT: ContextPanelState = {
  title: "Context",
  subtitle: "Select a workspace to see live details",
  items: [],
};

const StoreContext = createContext<Store | null>(null);

function detectWebGL(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [workspace, setWorkspace] = useState<WorkspaceId>("command");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [graphics, setGraphics] = useState<GraphicsQuality>("balanced");
  const [mapProvider, setMapProvider] = useState("https://tile.openstreetmap.org/{z}/{x}/{y}.png");
  const [panelOpen, setPanelOpen] = useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [context, setContext] = useState<ContextPanelState>(EMPTY_CONTEXT);
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [neighborhoods, setNeighborhoods] = useState<NeighborhoodStat[]>([]);
  const [selectedNeighborhood, setSelectedNeighborhood] = useState<string | null>(null);
  const [draft, setDraft] = useState<AmesRow>(DEFAULT_DRAFT);
  const [selectedRecordId, setSelectedRecordId] = useState<number | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [globalQuery, setGlobalQuery] = useState("");
  const [webgl, setWebgl] = useState(true);

  const notify = useCallback((message: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, tone, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  }, []);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const data = await api.get<Bootstrap>("data/bootstrap");
      setBootstrap(data);
      setUser(data.user);
      const prefs = data.preferences ?? {};
      if (data.theme === "light" || data.theme === "dark") setTheme(data.theme);
      if (typeof prefs.reducedMotion === "boolean") setReducedMotion(prefs.reducedMotion);
      if (prefs.graphics === "low" || prefs.graphics === "balanced" || prefs.graphics === "high") setGraphics(prefs.graphics);
      if (typeof prefs.mapProvider === "string" && prefs.mapProvider) setMapProvider(prefs.mapProvider);
    } catch (err) {
      notify((err as Error).message, "error");
    }
  }, [notify]);

  useEffect(() => {
    setWebgl(detectWebGL());
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) setReducedMotion(true);
    const requested = new URLSearchParams(window.location.search).get("workspace");
    if (requested && WORKSPACES.some((w) => w.id === requested)) setWorkspace(requested as WorkspaceId);
    void refreshBootstrap();
  }, [refreshBootstrap]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.motion = reducedMotion ? "reduced" : "full";
    document.documentElement.dataset.graphics = graphics;
  }, [theme, reducedMotion, graphics]);

  useEffect(() => {
    api
      .get<{ neighborhoods: NeighborhoodStat[] }>("data/neighborhoods")
      .then((r) => setNeighborhoods(r.neighborhoods))
      .catch(() => setNeighborhoods([]));
  }, []);

  const patchDraft = useCallback((patch: Record<string, string | number | null>) => setDraft((d) => ({ ...d, ...patch })), []);

  const value = useMemo<Store>(
    () => ({
      workspace,
      setWorkspace,
      theme,
      setTheme,
      reducedMotion,
      setReducedMotion,
      graphics,
      setGraphics,
      mapProvider,
      setMapProvider,
      panelOpen,
      setPanelOpen,
      sidebarCollapsed,
      setSidebarCollapsed,
      context,
      setContext,
      bootstrap,
      refreshBootstrap,
      user,
      setUser,
      neighborhoods,
      selectedNeighborhood,
      setSelectedNeighborhood,
      draft,
      setDraft,
      patchDraft,
      selectedRecordId,
      setSelectedRecordId,
      toasts,
      notify,
      dismissToast,
      globalQuery,
      setGlobalQuery,
      webgl,
    }),
    [workspace, theme, reducedMotion, graphics, mapProvider, panelOpen, sidebarCollapsed, context, bootstrap, refreshBootstrap, user, neighborhoods, selectedNeighborhood, draft, patchDraft, selectedRecordId, toasts, notify, dismissToast, globalQuery, webgl],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
