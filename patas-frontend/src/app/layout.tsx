import type { Metadata } from "next";
import { Sofia_Sans, Sofia_Sans_Extra_Condensed } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";

import { LiveUpdates } from "@/components/live/live-updates";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

// One family, two widths: the condensed cut is the sign lettering, for names and titles.
const sofia = Sofia_Sans({
  variable: "--font-sofia",
  subsets: ["latin", "latin-ext"],
});

const sofiaSign = Sofia_Sans_Extra_Condensed({
  variable: "--font-sofia-sign",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: "Patas",
  description:
    "Find an animal that fits your home, and adopt it with help from the first message to the handover.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${sofia.variable} ${sofiaSign.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-apricot focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-ink focus:shadow-lg"
        >
          Skip to main content
        </a>
        <Suspense
          fallback={
            <div className="enamel min-h-[4.5rem]" aria-hidden="true" />
          }
        >
          <SiteHeader />
        </Suspense>
        <div id="main-content" tabIndex={-1} className="flex flex-1 flex-col focus:outline-none">
          {children}
        </div>
        <SiteFooter />
        <Suspense fallback={null}>
          <LiveUpdates />
        </Suspense>
      </body>
    </html>
  );
}
