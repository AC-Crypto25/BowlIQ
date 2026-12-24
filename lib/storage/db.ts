/** Results saved in the browser. No videos or still frames are stored. */
import { type DBSchema, type IDBPDatabase, openDB } from "idb";
import type { Confidence, Setup } from "../types";

export interface Delivery {
  id: string;
  schemaVersion: 1;
  createdAt: string;
  setup: { arm: Setup["arm"]; style: Setup["style"]; view: Setup["view"]; pitchLengthM: number };
  timing: {
    startFrame: number;
    endFrame: number;
    elapsedS: number;
    effectiveFps: number;
    slowMotion: boolean;
    manuallyAdjusted: boolean;
  };
  speed: {
    distanceM: number;
    distanceSource: "default" | "marked";
    kmh: number;
    lowKmh: number;
    highKmh: number;
    confidence: Confidence;
  };
  bounce: { lengthM: number; zone: string } | null;
  turnCm: number | null;
  metrics: Record<string, { value: number | null; unit: string; reason?: string }>;
}

interface Schema extends DBSchema {
  deliveries: { key: string; value: Delivery };
}

let database: Promise<IDBPDatabase<Schema>> | null = null;

function db() {
  return (database ??= openDB<Schema>("bowlsense", 1, {
    upgrade(d) {
      d.createObjectStore("deliveries", { keyPath: "id" });
    },
  }));
}

export async function saveDelivery(delivery: Delivery): Promise<void> {
  await (await db()).put("deliveries", delivery);
}

/** Oldest first. */
export async function listDeliveries(): Promise<Delivery[]> {
  const all = await (await db()).getAll("deliveries");
  return all.map(({ id, schemaVersion, createdAt, setup, timing, speed, bounce, turnCm, metrics }) => ({ id, schemaVersion, createdAt, setup, timing, speed, bounce, turnCm, metrics })).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function deleteDelivery(id: string): Promise<void> {
  await (await db()).delete("deliveries", id);
}

export async function deleteAllDeliveries(): Promise<void> {
  await (await db()).clear("deliveries");
}

export function exportJson(deliveries: Delivery[]): string {
  return JSON.stringify({ app: "bowlsense", schemaVersion: 1, deliveries }, null, 2);
}

/** Spread of bounce lengths, only once there are enough marked deliveries of one style. */
export function lengthConsistency(deliveries: Delivery[], style: Setup["style"]) {
  const lengths = deliveries.filter((d) => d.setup.style === style && d.bounce).map((d) => d.bounce!.lengthM);
  if (lengths.length < 6) return { count: lengths.length, meanM: null, spreadM: null };
  const meanM = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const spreadM = Math.sqrt(lengths.reduce((a, l) => a + (l - meanM) ** 2, 0) / lengths.length);
  return { count: lengths.length, meanM, spreadM };
}
