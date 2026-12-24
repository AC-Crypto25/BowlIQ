"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="pt-8">
      <h1>Something went wrong</h1>
      <p className="mt-2">Your saved results are not affected.</p>
      <button className="btn btn-primary mt-4" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
