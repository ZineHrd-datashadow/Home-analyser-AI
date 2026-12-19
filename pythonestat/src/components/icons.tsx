import {
  Calculator,
  Cloud,
  Database,
  FlaskConical,
  Globe,
  History,
  Home,
  LayoutDashboard,
  Lightbulb,
  Map as MapIcon,
  Settings,
  Stethoscope,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type { WorkspaceId } from "@/lib/api";

/** One icon per workspace, used by the sidebar, breadcrumb, command palette and landing page. */
const WORKSPACE_ICONS: Record<WorkspaceId, LucideIcon> = {
  command: LayoutDashboard,
  earth: Globe,
  valuation: Calculator,
  house: Home,
  neighborhood: MapIcon,
  lab: FlaskConical,
  data: Database,
  diagnostics: Stethoscope,
  xai: Lightbulb,
  insights: TrendingUp,
  experiments: History,
  kaggle: Trophy,
  cloud: Cloud,
  settings: Settings,
};

export function WorkspaceIcon({ id, size = 16, className }: { id: WorkspaceId; size?: number; className?: string }) {
  const Icon = WORKSPACE_ICONS[id];
  return <Icon size={size} strokeWidth={1.75} className={className} aria-hidden />;
}

export function LogoMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#04211d" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 11.5 12 4l9 7.5" />
      <path d="M5.5 10v9h13v-9" />
      <path d="M10 19v-5h4v5" />
    </svg>
  );
}
