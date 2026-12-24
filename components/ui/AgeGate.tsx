"use client";

/** Self-declaration that the visitor is 18 or older, asked before first use. */
import { useState, useSyncExternalStore } from "react";

const KEY = "bowlsense.adult";
const listeners = new Set<() => void>();
let remembered = false;

function read(): boolean {
  try {
    return remembered || localStorage.getItem(KEY) === "yes";
  } catch {
    return remembered;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function AgeGate({ children }: { children: React.ReactNode }) {
  // null on the server, so that nothing flashes before the browser has been asked.
  const adult = useSyncExternalStore<boolean | null>(subscribe, read, () => null);
  const [ticked, setTicked] = useState(false);

  if (adult === null) return <p className="py-8 text-muted">Loading…</p>;
  if (adult) return <>{children}</>;

  return (
    <form
      className="panel my-4 flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ticked) return;
        remembered = true;
        try {
          localStorage.setItem(KEY, "yes");
        } catch {
          // Private browsing: ask again next visit.
        }
        listeners.forEach((l) => l());
      }}
    >
      <h2>Adults only</h2>
      <p>BowlSense is for people aged 18 and over. Do not use it if you are younger, or to analyse a child.</p>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 size-5" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
        <span>I am 18 or older.</span>
      </label>
      <button type="submit" className="btn btn-primary" disabled={!ticked}>
        Continue
      </button>
    </form>
  );
}
