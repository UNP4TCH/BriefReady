import type { Metadata } from "next";
import InfoShell from "@/components/InfoShell";
import { evidenceStats as stats } from "@/data/evidenceStats";
import { samplePresets } from "@/data/samplePresets";

const title = "Evidence & Verification — BriefReady";
const description = "Inspect BriefReady’s verification rules, reproducible checks, examples and limits.";
export const metadata: Metadata = { title: { absolute: title }, description, alternates: { canonical: "/evidence" },
  openGraph: { title, description, url: "/evidence", type: "website" }, twitter: { card: "summary", title, description } };

export default function Evidence() {
  const rounds = [stats.roundOne];
  const metrics = stats.eval;
  return <InfoShell>
    <div className="infoHead">
      <h1>Evidence &amp; verification</h1>
      <p>Every figure below comes directly from our fixed automated test suite and reproducible evaluation script.</p>
    </div>
    <dl className="metrics" aria-label="Evaluation results">
      {[
        ["Confirmations without a source quote", `${metrics.unquotedConfirmations} of ${metrics.confirmations}`],
        ["Exclusions that reached the checklist", `${metrics.negatedItemsLeakedToChecklist} of ${metrics.exclusionChecks}`],
        ["Reply checks passed", metrics.replyChecks],
        ["Conditional deadline checks passed", metrics.deadlineChecks],
      ].map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
    <section className="paper"><h2>Why not just ask an AI chat?</h2>
      <blockquote className="proofQuote">
        “Build a <mark className="unclear">modern</mark> <mark className="confirmed">website</mark> <mark className="unclear">quickly</mark>”<br/>
        “<mark className="excluded">Do not include online payments or a blog</mark>”
      </blockquote>
      <div className="comparison">
        <div><h3>Generic AI chat</h3><p>A plausible answer can invent a page count, timeline or tech stack. A summary can also miss the word “not”. These are illustrative risks.</p></div>
        <div><h3>BriefReady</h3><p>The website is explicit. Style and timing need clarification. Unresolved fields say “To be confirmed”. Unquoted claims are quarantined, and payments and a blog stay out of the checklist.</p></div>
      </div>
    </section>
    <section className="paper"><h2>How we know it works</h2>
      <p>EvidenceGuard checks the verbatim source span, negation context, relevance to the slot, and vague or historical wording.</p>
      <p>The verified test run included <strong>{stats.tests} automated tests</strong>. We also evaluated {metrics.requests} requests across {metrics.runs} runs.</p>
      <p>These rates describe our fixed test corpus only. Run <code>npm run eval</code> to reproduce them with local rules and simulated adversarial AI output.</p>
      {rounds.map((study, index) => <div key={index}>
        <h3>Round {index + 1} historical baseline</h3>
        <p>In our initial audit of freelance requests, {study.vague} used vague language, {study.missingHandover} lacked hosting or handover details and {study.missingSignOff} lacked completion criteria. {study.unresolved} of scoping decisions were unresolved.</p>
      </div>)}
    </section>
    <section className="paper"><h2>Run it yourself</h2>
      <p>Choose a sample to analyze. If you have a draft, the workbench keeps it safe. Save and clear it to try a sample.</p>
      <div className="launchers">{samplePresets.filter(p => ["negative-test","mixed-language","trust-test","data-brief"].includes(p.id)).map(p =>
        <a key={p.id} href={"/?preset="+p.id+"&autorun=1"}><span data-kind={p.id}>{p.badge}</span><strong>{p.title}</strong></a>)}</div>
    </section>
    <section className="paper"><h2>Limits</h2>
      <p>BriefReady does not estimate prices or delivery times. New idioms can escape the rules. Check screenshots and transcripts against the original, especially when images or audio are unclear.</p>
      <p>Your browser downloads a transcription model the first time you use voice notes. Serverless rate limits apply per running instance.</p>
    </section>
  </InfoShell>;
}
