import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Filming guide" };

export default function Guide() {
  return (
    <article className="flex flex-col gap-5 pt-4">
      <h1>Filming guide</h1>
      <p className="text-muted">Good video matters more than anything the app does afterwards.</p>

      <section className="panel">
        <h2>Camera settings</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>At least 60 frames per second. 120 or 240 is better: each frame is a smaller slice of time.</li>
          <li>Bright light. A blurred ball is hard to find.</li>
          <li>On iPhone, set Camera &gt; Formats &gt; Most Compatible if your browser cannot open the video.</li>
          <li>Send the original file. A clip that is slow for only part of its length cannot be timed.</li>
        </ul>
      </section>

      <section className="panel">
        <h2>Where to put the phone</h2>
        <p className="mt-2">Use a tripod or wedge the phone firmly. It must not move during the delivery.</p>
        <h3 className="mt-3">Side-on (best for speed)</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>Level with the middle of the pitch, 12 m or more to the side, about waist to chest height.</li>
          <li>Landscape, with both sets of stumps and the whole bowler in the picture.</li>
          <li>Gives run-up speed, front knee, trunk lean forward and bowling arm timing.</li>
        </ul>
        <h3 className="mt-3">Behind the bowler</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>Behind the bowling end, in line with the middle of the pitch, raised to head height or a little above.</li>
          <li>Keep both popping creases and their edges visible.</li>
          <li>Gives head position, trunk lean sideways and a rough idea of turn.</li>
        </ul>
      </section>

      <section className="panel">
        <h2>For the best result</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>One delivery per video, under 60 seconds. Start a few steps before the delivery stride.</li>
          <li>Keep filming until the ball reaches the batter and you have followed through.</li>
          <li>Wear clothing that stands out from the background and use a ball that does too.</li>
          <li>Film only people who have agreed to be filmed.</li>
        </ul>
      </section>

      <Link href="/analyze" className="btn btn-primary">
        Analyse a delivery
      </Link>
    </article>
  );
}
