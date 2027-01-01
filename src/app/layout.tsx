import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Inter, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--font-jakarta", display: "swap" });
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-inter", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex", display: "swap" });

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F8FC" },
    { media: "(prefers-color-scheme: dark)", color: "#0A0D14" },
  ],
  width: "device-width",
  initialScale: 1,
};

const title = "BriefReady — Epistemic Client Brief Auditor";
const description = "Turn messy client messages into verified, contradiction-checked project briefs without inventing what the client never said.";
const preview = "/og-preview.png";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://brief-ready-flame.vercel.app"),
  title,
  description,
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
    title,
    description,
    images: [{ url: preview, width: 1200, height: 630, alt: title, type: "image/png" }],
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [preview],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html data-theme="light" lang="en" className={`${jakarta.variable} ${inter.variable} ${mono.variable}`}>
      <body>
        <div className="contours" aria-hidden="true"/>
        {children}
      </body>
    </html>
  );
}
