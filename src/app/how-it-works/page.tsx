import Link from "next/link";
import type { Metadata } from "next";
import InfoShell from "@/components/InfoShell";
import { FileInput, LockKeyhole, ScanText, MessagesSquare } from "lucide-react";

const title = "How It Works — BriefReady";
const description = "Follow a request from local file intake and privacy settings to a quote-linked brief and client replies.";
export const metadata: Metadata = { title: { absolute: title }, description, alternates: { canonical: "/how-it-works" },
  openGraph: { title, description, url: "/how-it-works", type: "website" }, twitter: { card: "summary", title, description } };

const symbols = [FileInput, LockKeyhole, ScanText, MessagesSquare];
const steps = [
  ["Bring the request", "Paste a client message or read a WhatsApp .txt export, an .eml email, a screenshot or a voice note locally. Check the text for transcription errors."],
  ["Choose what leaves your device", "The local scan flags contact details. Mask them as EMAIL_1 and PHONE_1 before Gemini extraction, or select Local Only Mode to keep analysis in the browser."],
  ["Check the evidence", "EvidenceGuard checks each quote, its context and its relevance to seven scoping decisions. ScopeSense points out contradictory requests and trade-offs. Select a quote to inspect its source."],
  ["Ask, edit and reconcile", "Edit the brief and confirmed-only checklist. Copy your questions for WhatsApp or email. When the client replies, use ReplyLoop to compare changes and decide which conflicting details to keep."],
];

export default function Guide() {
  return <InfoShell>
    <div className="infoHead">
      <h1>How it works</h1>
      <p>From raw client message to verified scope in four transparent stages.</p>
    </div>
    <div className="guideGrid">
      {steps.map(([heading, body], i) => {
        const Symbol = symbols[i];
        return (
          <section className="paper guideStep" key={heading}>
            <div className="guideStepTop">
              <span className="index"><Symbol size={22}/></span>
              <span className="stepNum">0{i + 1}</span>
            </div>
            <h2>{heading}</h2>
            <p>{body}</p>
          </section>
        );
      })}
    </div>
    <section className="privacyGuide">
      <div>
        <h2>What stays on your device?</h2>
        <p>Files are read locally. Drafts stay in this tab until you clear them or close it. Local Only Mode also keeps the analysis on your device.</p>
        <p>With AI enabled, Google Gemini receives the text for extraction. A local fallback can run after a failed request.</p>
      </div>
      <Link prefetch={false} className="primary" href="/">Open Workbench</Link>
    </section>
  </InfoShell>;
}
