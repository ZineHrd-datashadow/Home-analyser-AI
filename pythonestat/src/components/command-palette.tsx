"use client";

/**
 * Command palette (Ctrl/⌘ K): one entry point for switching workspace,
 * jumping to a neighbourhood, searching records and running quick actions.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Home, MapPin, Moon, PanelRight, Search, Sparkles, Sun, Table2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { WORKSPACES, WORKSPACE_GROUPS, api, fmtNum, fmtUSD } from "@/lib/api";
import { WorkspaceIcon } from "./icons";

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  run: () => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onTogglePanel: () => void;
}

export function CommandPalette({ open, onClose, onTogglePanel }: Props) {
  if (!open) return null;
  // Mounted only while open, so the query and selection reset on every use.
  return <PaletteBody onClose={onClose} onTogglePanel={onTogglePanel} />;
}

function PaletteBody({ onClose, onTogglePanel }: Omit<Props, "open">) {
  const { setWorkspace, neighborhoods, setSelectedNeighborhood, setGlobalQuery, theme, setTheme, reducedMotion, setReducedMotion } = useStore();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const matches = (text: string) => !q || text.toLowerCase().includes(q);
    const out: PaletteItem[] = [];

    for (const w of WORKSPACES) {
      const group = WORKSPACE_GROUPS.find((g) => g.id === w.group)?.label ?? "";
      if (!matches(`${w.label} ${w.hint} ${group}`)) continue;
      out.push({
        id: `ws-${w.id}`,
        group: "Workspaces",
        label: w.label,
        hint: `${group} · ${w.hint}`,
        icon: <WorkspaceIcon id={w.id} size={16} />,
        run: () => setWorkspace(w.id),
      });
    }

    if (q) {
      for (const n of neighborhoods.filter((nb) => matches(`${nb.name} ${nb.code}`)).slice(0, 6)) {
        out.push({
          id: `nb-${n.code}`,
          group: "Neighbourhoods",
          label: n.name,
          hint: `${n.code} · ${fmtNum(n.records)} sales · median ${fmtUSD(n.median)}`,
          icon: <MapPin size={16} />,
          run: () => {
            setSelectedNeighborhood(n.code);
            setWorkspace("neighborhood");
          },
        });
      }
      const text = query.trim();
      out.push({
        id: "records",
        group: "Records",
        label: `Search records for “${text}”`,
        hint: "Opens Data Intelligence with this filter",
        icon: <Table2 size={16} />,
        run: () => {
          setGlobalQuery(text);
          setWorkspace("data");
        },
      });
    }

    const nextTheme = theme === "dark" ? "light" : "dark";
    const actions: PaletteItem[] = [
      {
        id: "theme",
        group: "Actions",
        label: `Switch to ${nextTheme} theme`,
        icon: nextTheme === "light" ? <Sun size={16} /> : <Moon size={16} />,
        run: () => {
          setTheme(nextTheme);
          api.post("cloud/settings", { theme: nextTheme, preferences: {} }).catch(() => undefined);
        },
      },
      {
        id: "motion",
        group: "Actions",
        label: reducedMotion ? "Turn motion back on" : "Reduce motion",
        hint: "Light streaks, tilt and parallax",
        icon: <Sparkles size={16} />,
        run: () => {
          const next = !reducedMotion;
          setReducedMotion(next);
          api.post("cloud/settings", { theme, preferences: { reducedMotion: next } }).catch(() => undefined);
        },
      },
      { id: "panel", group: "Actions", label: "Toggle contextual panel", icon: <PanelRight size={16} />, run: onTogglePanel },
      { id: "landing", group: "Actions", label: "Go to the landing page", icon: <Home size={16} />, run: () => router.push("/") },
    ];
    for (const action of actions) if (matches(`${action.label} ${action.hint ?? ""}`)) out.push(action);

    return out;
  }, [query, neighborhoods, theme, reducedMotion, setWorkspace, setSelectedNeighborhood, setGlobalQuery, setTheme, setReducedMotion, onTogglePanel, router]);

  const index = Math.min(active, Math.max(items.length - 1, 0));

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const choose = (item: PaletteItem | undefined) => {
    if (!item) return;
    item.run();
    onClose();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const count = Math.max(items.length, 1);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((index + 1) % count);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((index - 1 + count) % count);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(items[index]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="cmdk-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-strong depth-pop cmdk" role="dialog" aria-modal="true" aria-label="Search and commands">
        <div className="relative flex-none">
          <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-dim)]" aria-hidden />
          <input
            autoFocus
            className="cmdk-input"
            placeholder="Search workspaces, neighbourhoods, records or actions"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={items[index] ? `cmdk-${items[index].id}` : undefined}
          />
        </div>

        <div id="cmdk-list" ref={listRef} className="cmdk-list scroll-thin" role="listbox" aria-label="Results">
          {items.length ? (
            items.map((item, i) => (
              <div key={item.id}>
                {i === 0 || items[i - 1].group !== item.group ? <p className="cmdk-group">{item.group}</p> : null}
                <button
                  type="button"
                  id={`cmdk-${item.id}`}
                  role="option"
                  aria-selected={i === index}
                  className="cmdk-item"
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(item)}
                >
                  <span className="cmdk-icon">{item.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{item.label}</span>
                    {item.hint ? <span className="block truncate text-caption text-[var(--text-dim)]">{item.hint}</span> : null}
                  </span>
                  {i === index ? <CornerDownLeft size={14} className="flex-none text-[var(--text-dim)]" aria-hidden /> : null}
                </button>
              </div>
            ))
          ) : (
            <p className="px-3 py-10 text-center text-body text-[var(--text-dim)]">Nothing matches that search.</p>
          )}
        </div>

        <div className="cmdk-foot">
          <span className="inline-flex items-center gap-1.5">
            <kbd className="kbd">↑</kbd>
            <kbd className="kbd">↓</kbd> Navigate
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="kbd">Enter</kbd> Open
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="kbd">Esc</kbd> Close
          </span>
        </div>
      </div>
    </div>
  );
}
