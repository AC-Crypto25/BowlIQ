import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <article className="flex flex-col gap-4 pt-4">
      <h1>Privacy</h1>

      <section className="panel">
        <h2>Your video stays on your device</h2>
        <p className="mt-2">
          All video analysis runs in your browser. The video is never uploaded. There are no accounts, and BowlSense sets
          no advertising or tracking cookies. The website host may keep ordinary server logs, such as your IP address and
          the pages requested.
        </p>
      </section>

      <section className="panel">
        <h2>Saved results</h2>
        <p className="mt-2">
          Measurements are saved in this browser only. No video or picture is saved. Clearing your browser data
          deletes them. You can export or delete them on the History page.
        </p>
      </section>

      <section className="panel">
        <h2>Local analysis</h2>
        <p className="mt-2">The on-device tracking models do not send your video or measurements to an external service. Film only people who agree to be recorded.</p>
      </section>
    </article>
  );
}
