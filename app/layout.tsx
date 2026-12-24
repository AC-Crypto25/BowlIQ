import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "BowlSense: bowling speed and feedback from your phone video", template: "%s · BowlSense" },
  description: "For cricket bowlers aged 18 and over. Upload a video of one delivery for an estimated speed and feedback.",
};

export const viewport: Viewport = { themeColor: "#0f241b" };

const NAV = [
  { href: "/analyze", label: "Analyse" },
  { href: "/history", label: "History" },
  { href: "/guide", label: "Filming guide" },
  { href: "/privacy", label: "Privacy" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:p-2">
          Skip to content
        </a>
        <header className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link href="/" className="text-lg font-extrabold no-underline">
            Bowl<span className="text-ball-light">Sense</span>
          </Link>
          <nav aria-label="Main" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} className="py-2">
                {item.label}
              </Link>
            ))}
          </nav>
        </header>
        <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 pb-12">
          {children}
        </main>
        <footer className="mx-auto w-full max-w-3xl px-4 py-6 text-sm text-muted">
          For adults aged 18 and over only. Speeds are estimates from video, not radar readings.
        </footer>
      </body>
    </html>
  );
}
