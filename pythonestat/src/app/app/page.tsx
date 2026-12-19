import type { Metadata } from "next";
import AppShell from "@/components/shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ESTATIQ AI — Workspace",
  description: "The ESTATIQ AI spatial workspace: Earth Explorer, Property Valuation, 3D House Studio, Model Laboratory and more.",
};

export default function WorkspacePage() {
  return <AppShell />;
}
