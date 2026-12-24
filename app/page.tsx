import Link from "next/link";
import { AgeGate } from "@/components/ui/AgeGate";

export default function Home() {
  return (
    <div className="flex flex-col gap-6 pt-4">
      <section>
        <h1>How fast was that ball?</h1>
        <p className="mt-2 text-muted">
          Film one delivery on your phone. BowlSense estimates the speed and gives feedback on your run-up, head, arms,
          release and length. For bowlers aged 18 and over.
        </p>
      </section>

      <AgeGate>
        <Link href="/analyze" className="btn btn-primary text-lg">
          Analyse a delivery
        </Link>
      </AgeGate>

      <section className="panel">
        <h2>How it works</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Choose a video of one delivery. It stays on your device.</li>
          <li>Say which arm you bowl with and where the camera was.</li>
          <li>Check the release and arrival frames the app proposes, and correct them if needed.</li>
          <li>Mark the pitch if you want bounce and length.</li>
          <li>Read your speed, with its range, and your feedback.</li>
        </ol>
      </section>

      <section className="panel">
        <h2>What it will not do</h2>
        <p className="mt-2 text-muted">
          It does not measure spin rate, seam or swing, judge whether an action is legal, or assess injuries. When a video
          cannot support a measurement, it says so instead of guessing.
        </p>
        <p className="mt-2">
          <Link href="/guide">Read the filming guide</Link> before your next net session.
        </p>
      </section>
    </div>
  );
}
