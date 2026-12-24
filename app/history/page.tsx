import type { Metadata } from "next";
import { HistoryList } from "@/components/history/HistoryList";
import { AgeGate } from "@/components/ui/AgeGate";

export const metadata: Metadata = { title: "History" };

export default function History() {
  return (
    <div className="flex flex-col gap-4 pt-2">
      <h1>History</h1>
      <AgeGate>
        <HistoryList />
      </AgeGate>
    </div>
  );
}
