"use client";

import Link from "next/link";
import { UPLOAD } from "@/lib/config";

export function UploadStep({ onFile, busy, error }: { onFile: (file: File) => void; busy: boolean; error: string | null }) {
  return (
    <section className="panel flex flex-col gap-3">
      <h2>Choose a video</h2>
      <p>
        One delivery, up to {UPLOAD.maxSeconds} seconds and 500 MB, as MP4, MOV or WebM. It is processed on your device
        and never uploaded.
      </p>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Video file</span>
        <input
          type="file"
          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
          className="field"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFile(file);
            e.target.value = "";
          }}
        />
      </label>
      {busy && <p role="status">Reading the video…</p>}
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <p className="text-sm text-muted">
        Not filmed yet? Read the <Link href="/guide">filming guide</Link>.
      </p>
    </section>
  );
}
