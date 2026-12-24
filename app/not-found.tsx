import Link from "next/link";

export default function NotFound() {
  return (
    <div className="pt-8">
      <h1>Page not found</h1>
      <p className="mt-3">
        <Link href="/">Go to the home page</Link>
      </p>
    </div>
  );
}
