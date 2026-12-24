import type { Metadata } from "next";
import { connection } from "next/server";
import { AnalyzeFlow } from "@/components/AnalyzeFlow";
import { AgeGate } from "@/components/ui/AgeGate";
import { coachConfig } from "@/lib/coach/config";

export const metadata: Metadata = { title: "Analyse a delivery" };

export default async function Analyze() {
  // Read the switch at request time, so changing it needs no rebuild.
  await connection();
  return (
    <AgeGate>
      <AnalyzeFlow aiEnabled={coachConfig(process.env) !== null} />
    </AgeGate>
  );
}
