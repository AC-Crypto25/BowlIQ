import type { Metadata } from "next";
import { COACH_LIMITS } from "@/lib/config";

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
          Numbers and feedback are saved in this browser only. No video or picture is saved. Clearing your browser data
          deletes them. You can export or delete them on the History page. We also remember that you confirmed you are 18
          or older.
        </p>
      </section>

      <section className="panel">
        <h2>Quick feedback</h2>
        <p className="mt-2">Built-in rules that run on your device. Nothing is sent anywhere.</p>
      </section>

      <section className="panel">
        <h2>AI coach (optional)</h2>
        <p className="mt-2">
          Only if you choose it and agree, your measurements and up to {COACH_LIMITS.maxFrames} still pictures are sent
          through our server to Google&apos;s Gemini service. Faces are pixelated first and you see the exact pictures
          before they are sent. You can send measurements only. We do not store or log them. Google handles them under its{" "}
          <a href="https://ai.google.dev/gemini-api/terms">Gemini API terms</a>.
        </p>
        <p className="mt-2">
          To limit cost, we count requests using a scrambled (salted hash) form of your IP address, which expires after 24
          hours. There is a limit of {COACH_LIMITS.perIpPerDay} AI reports per day for each connection.
        </p>
      </section>

      <section className="panel">
        <h2>Age</h2>
        <p className="mt-2">BowlSense is only for adults aged 18 and over.</p>
      </section>
    </article>
  );
}
