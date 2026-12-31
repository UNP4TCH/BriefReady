import type { Metadata } from "next";
import InfoShell from "@/components/InfoShell";
import { evidenceStats as stats } from "@/data/evidenceStats";
import { samplePresets } from "@/data/samplePresets";

const title = "Evidence & Verification — BriefReady";
const description = "Inspect BriefReady’s verification rules, reproducible checks, examples and limits.";
export const metadata: Metadata = { title: { absolute: title }, description, alternates: { canonical: "/evidence" },
  openGraph: { title, description, url: "/evidence", type: "website" }, twitter: { card: "summary", title, description } };

export default function Evidence() {
  const study = stats.roundOne;
  const metrics = stats.eval;
  return <InfoShell><h1>Evidence &amp; verification</h1>
    <section className="paper"><h2>Why not just ask an AI chat?</h2>
      <p>“Build a modern website quickly”</p><p>“Do not include online payments or a blog”</p>
      <div className="comparison">
        <div><h3>Generic AI chat</h3><p>A plausible answer can invent a page count, timeline or tech stack. A summary can also miss the word “not”. These are illustrative risks.</p></div>
        <div><h3>BriefReady</h3><p>The website is explicit. Style and timing need clarification. Unresolved fields say “To be confirmed”. Unquoted claims are quarantined, and payments and a blog stay out of the checklist.</p></div>
      </div>
    </section>
    <section className="paper"><h2>How we know it works</h2>
      <p>EvidenceGuard checks the verbatim source span, negation context, relevance to the slot, and vague or historical wording.</p>
      <p><strong>{stats.tests} automated tests</strong> in the verified test run.</p>
      <p>Across {metrics.runs} runs on {metrics.requests} requests, {metrics.unquotedConfirmations} of {metrics.confirmations} confirmations lacked a source quote. {metrics.negatedItemsLeakedToChecklist} of {metrics.exclusionChecks} exclusion checks leaked into the checklist.</p>
      <p>Passed {metrics.replyChecks} reply checks and {metrics.deadlineChecks} conditional deadline checks.</p>
      <p>These rates describe our fixed test corpus only. Run <code>npm run eval</code> to reproduce them with local rules and simulated adversarial AI output.</p>
      <h3>Round 1 historical baseline</h3>
      <p>In our Round 1 audit of 10 freelance requests, {study.vague} used vague language, {study.missingHandover} lacked hosting or handover details and {study.missingSignOff} lacked completion criteria. {study.unresolved} of scoping decisions were unresolved.</p>
    </section>
    <section className="paper"><h2>Run it yourself</h2>
      <p>Choose a sample to analyze. If you have a draft, the workbench keeps it safe. Save and clear it to try a sample.</p>
      <div className="filters">{samplePresets.filter(p => ["negative-test","mixed-language","trust-test","data-brief"].includes(p.id)).map(p =>
        <a className="quiet" key={p.id} href={"/?preset="+p.id+"&autorun=1"}>{p.badge}</a>)}</div>
    </section>
    <section className="paper"><h2>Limits</h2>
      <p>BriefReady does not estimate prices or delivery times. New idioms can escape the rules. Check screenshots and transcripts against the original, especially when images or audio are unclear. Voice notes require a first-use model download of about 80 MB. Serverless rate limits apply per running instance.</p>
    </section>
  </InfoShell>;
}
