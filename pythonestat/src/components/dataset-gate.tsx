"use client";

/**
 * Shown instead of the workspaces when the project has no dataset yet.
 * The user uploads their own real-estate CSV (train file with a SalePrice
 * target, optional test file) or explicitly loads the bundled Ames sample.
 */
import { useState } from "react";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { GlassCard, NeuButton } from "./ui";

type Busy = null | "train" | "test" | "sample";

export function DatasetGate() {
  const { refreshBootstrap, notify } = useStore();
  const [busy, setBusy] = useState<Busy>(null);
  const [trainName, setTrainName] = useState<string | null>(null);
  const [trainDone, setTrainDone] = useState(false);

  const upload = async (file: File, split: "train" | "test") => {
    setBusy(split);
    try {
      const csv = await file.text();
      const res = await api.post<{ rows: number; hasTarget: boolean }>("data/import", { name: file.name, split, csv });
      notify(`Imported ${file.name}: ${res.rows} rows.`, "success");
      if (split === "train") {
        setTrainName(file.name);
        setTrainDone(true);
        await refreshBootstrap(); // a train file is enough to open the workspace
      } else {
        await refreshBootstrap();
      }
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const loadSample = async () => {
    setBusy("sample");
    try {
      await api.post("data/load-sample");
      notify("Sample Ames dataset loaded.", "success");
      await refreshBootstrap();
    } catch (err) {
      notify((err as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto grid max-w-3xl gap-4 py-6">
      <div className="page-header">
        <div>
          <p className="eyebrow">Get started</p>
          <h1 className="page-title">Add your real-estate dataset</h1>
          <p className="page-lede">
            No dataset was found in this workspace. Upload a CSV of properties to start valuing, analysing and modelling.
            The database tables were created automatically.
          </p>
        </div>
      </div>

      <GlassCard className="p-5">
        <h2 className="font-display text-[1.05rem] font-semibold text-[var(--text)]">1 · Training file (required)</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
          A .csv with one row per property, an optional <code>Id</code> column and a <code>SalePrice</code> column (the price to
          learn). The models use Ames-style columns such as <code>Neighborhood</code>, <code>OverallQual</code>,{" "}
          <code>GrLivArea</code>, <code>YearBuilt</code>.
        </p>
        <label className="mt-3 inline-block">
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            disabled={busy !== null}
            onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0], "train")}
          />
          <span className="neu-btn neu-accent inline-flex h-9 cursor-pointer items-center gap-2 px-4 text-body">
            {busy === "train" ? "Importing…" : trainDone ? `Imported: ${trainName}` : "Choose training CSV"}
          </span>
        </label>
      </GlassCard>

      <GlassCard className="p-5">
        <h2 className="font-display text-[1.05rem] font-semibold text-[var(--text)]">2 · Test file (optional)</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
          Same columns without <code>SalePrice</code>. You can also add it later from Kaggle Studio.
        </p>
        <label className="mt-3 inline-block">
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            disabled={busy !== null}
            onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0], "test")}
          />
          <span className="neu-btn inline-flex h-9 cursor-pointer items-center gap-2 px-4 text-body">
            {busy === "test" ? "Importing…" : "Choose test CSV"}
          </span>
        </label>
      </GlassCard>

      <GlassCard className="p-5">
        <h2 className="font-display text-[1.05rem] font-semibold text-[var(--text)]">No data yet? Try the sample</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
          Loads the bundled Kaggle Ames Housing files (1,460 train / 1,459 test) into your database so you can explore the platform.
        </p>
        <div className="mt-3">
          <NeuButton disabled={busy !== null} onClick={() => void loadSample()}>
            {busy === "sample" ? "Loading sample…" : "Load Ames sample dataset"}
          </NeuButton>
        </div>
      </GlassCard>
    </div>
  );
}
