import type { Metadata } from "next";
import { AnalyzeFlow } from "@/components/AnalyzeFlow";

export const metadata: Metadata = { title: "Analyse a delivery" };

export default function Analyze() {
  return <AnalyzeFlow />;
}
