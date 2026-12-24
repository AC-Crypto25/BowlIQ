"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ReportView } from "@/components/results/ReportView";
import { ZONE_LABELS } from "@/lib/physics/length";
import type { LengthZone } from "@/lib/config";
import { deleteAllDeliveries, deleteDelivery, type Delivery, exportJson, lengthConsistency, listDeliveries } from "@/lib/storage/db";
import { ConfidenceBadge } from "@/components/ui/ConfidenceBadge";
import { TrendChart } from "./TrendChart";

const STYLES = [
  { id: "pace", title: "Pace" },
  { id: "spin", title: "Spin" },
] as const;

export function HistoryList() {
  const [items, setItems] = useState<Delivery[] | null>(null);
  const [error, setError] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);

  const refresh = () => listDeliveries().then(setItems, () => setError(true));
  useEffect(() => {
    listDeliveries().then(setItems, () => setError(true));
  }, []);

  if (error) return <p className="notice">This browser does not allow saved results (private browsing can cause this).</p>;
  if (!items) return <p role="status">Loading…</p>;
  if (!items.length) {
    return (
      <div className="panel">
        <p>No saved deliveries yet.</p>
        <Link href="/analyze" className="btn btn-primary mt-3">
          Analyse a delivery
        </Link>
      </div>
    );
  }

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportJson(items)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "bowlsense-history.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  /** Two presses to delete, without a blocking browser dialog. */
  const remove = async (key: string) => {
    if (confirming !== key) return setConfirming(key);
    await (key === "all" ? deleteAllDeliveries() : deleteDelivery(key));
    setConfirming(null);
    await refresh();
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="notice">These results live only in this browser. Clearing its data deletes them. Export a copy to keep them.</p>

      {STYLES.map(({ id, title }) => {
        const group = items.filter((d) => d.setup.style === id);
        if (!group.length) return null;
        const length = lengthConsistency(items, id);
        return (
          <div key={id} className="flex flex-col gap-2">
            <TrendChart title={title} deliveries={group.slice(-30)} />
            <p className="text-sm text-muted">
              {length.spreadM === null
                ? `${title} length consistency appears after 6 saved deliveries with a marked pitch (${length.count} so far).`
                : `${title} length: average ${length.meanM!.toFixed(1)} m from the stumps, typically within ${length.spreadM.toFixed(1)} m of that, over ${length.count} deliveries.`}
            </p>
          </div>
        );
      })}

      <ul className="flex flex-col gap-3">
        {[...items].reverse().map((d) => (
          <li key={d.id} className="panel">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="tabular-nums">{d.speed.kmh.toFixed(1)} km/h</h2>
              <time dateTime={d.createdAt} className="text-sm text-muted">
                {new Date(d.createdAt).toLocaleString()}
              </time>
            </div>
            <p className="tabular-nums">
              Range {d.speed.lowKmh.toFixed(1)}–{d.speed.highKmh.toFixed(1)} km/h · {d.setup.arm}-arm {d.setup.style},{" "}
              {d.setup.view === "side" ? "side-on" : "from behind"}
            </p>
            <p className="text-sm">
              {d.bounce ? `${ZONE_LABELS[d.bounce.zone as LengthZone]}, ${d.bounce.lengthM} m` : "Length not measured"}
              {d.timing.manuallyAdjusted ? " · frames adjusted by you" : ""}
            </p>
            <p className="mt-1">
              <ConfidenceBadge level={d.speed.confidence} />
            </p>
            <details className="mt-2">
              <summary className="cursor-pointer py-1">Feedback</summary>
              <ReportView report={d.feedback.report} mode={d.feedback.mode} />
            </details>
            <button type="button" className="btn mt-2" onClick={() => remove(d.id)}>
              {confirming === d.id ? "Press again to delete" : "Delete"}
            </button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={download}>
          Export as JSON
        </button>
        <button type="button" className="btn" onClick={() => remove("all")}>
          {confirming === "all" ? "Press again to delete everything" : "Delete all"}
        </button>
      </div>
    </div>
  );
}
