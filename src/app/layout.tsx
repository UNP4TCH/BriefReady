import type { Metadata, Viewport } from "next";
import { APP_URL } from "./site";
import { Figtree, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex", display: "swap" });
const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" });

export const viewport: Viewport = {
  themeColor: "#F8F8F7",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: "BriefReady — Turn Messy Client Requests Into Verified Project Briefs",
    template: "%s | BriefReady",
  },
  description:
    "Paste a raw client message from WhatsApp, email, or a freelance board. BriefReady separates confirmed requirements from vague wording and missing decisions without inventing assumptions.",
  keywords: [
    "project brief generator",
    "freelance scope checker",
    "client request audit",
    "prevent scope creep",
    "requirements verification",
    "project scoping tool",
  ],
  authors: [{ name: "Susmit Dey" }],
  creator: "Susmit Dey",
  applicationName: "BriefReady",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "BriefReady",
    title: "BriefReady — Verification First Project Brief Review",
    description:
      "Separate confirmed scope from vague wording and missing decisions. Editable brief, confirmed only checklist, and priority ranked client questions.",
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: "BriefReady — Turn Messy Client Requests Into Verified Project Briefs",
    description:
      "No assumptions. No invented requirements. Paste a raw client request and get an evidence backed brief in under two minutes.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html data-theme="light" lang="en" className={`${figtree.variable} ${mono.variable}`}>
      <body>
        <div className="contours" aria-hidden="true"/>
        {children}
      </body>
    </html>
  );
}
