import { pathToFileURL } from "node:url";
import { samplePresets } from "../src/data/samplePresets";
import { normalizeInput } from "../src/lib/inputNormalizer";
import { buildFallbackExtractions } from "../src/lib/localScanner";
import { runEvidenceGuard } from "../src/lib/evidenceGuard";
import { buildAuditResult } from "../src/lib/auditEngine";
import { reconcileClientReply } from "../src/lib/replyLoop";
import type { LlmExtractedItem } from "../src/types/brief";

const excluded: Record<string,string[]> = {
  "negative-test": ["online payments", "blog"],
  "chat-log": ["online delivery ordering"],
  "mixed-language": ["blog","online payment"],
  "data-brief": ["automated email alerts","mobile app views"],
  "video-design": ["3D animation"],
  "trust-test": ["in-app payments"],
};
const adversarial: [string,string[]][] = [
  ["Do not include:\n- Blog section\n- Customer login accounts\n\nWe need a website.", ["blog","login"]],
  ["Online payments are not needed. Home page.",["online payments"]],
  ["We do not need extra modules, i.e. online payments",["online payments"]],
  ["No blog, just a contact form",["blog"]],
  ["Build a contact form. Actually, no contact\nform.",["contact form"]],
  ["Build a contact form. Actually, no contact  form.",["contact form"]],
  ["Payment gateway nahi chahiye",["payment gateway"]],
  ["Please omit login.",["login"]],
  ["Contact form is out of scope.",["contact form"]],
  ["Need a 3-page website by 20 Jan. Blog mat dalna.",["blog"]],
  ["Our old website cost ₹50,000. Need a modern website quickly.",[]],
  ["[10:42 PM, 28/12/2026] No Stress Studio: Contact form",[]],
  ["No later than 12 January. Not sure about budget.",[]],
];
export function runEval() {
  const cases: [string,string[]][] = [...samplePresets.map((p): [string,string[]] =>
    [p.text, excluded[p.id] ?? []]), ...adversarial];
  let unquotedConfirmations = 0, negatedItemsLeakedToChecklist = 0;
  let confirmations = 0, exclusionChecks = 0;
  const clean = (text: string) => text.toLowerCase().replace(/\s+/g," ");
  for (const [raw, blocked] of cases) {
    const input = normalizeInput(raw);
    const local = buildFallbackExtractions(input).extractions;
    const adversary: LlmExtractedItem[] = [...local.filter(i => i.classification !== "excluded"),
      ...[...blocked,"invented mega checkout"].map(verbatimQuote => ({
        slot: "core_features" as const, classification: "confirmed" as const, verbatimQuote, claim: "invented claim",
      }))];
    for (const mode of ["fallback","ai"] as const) {
      const verified = runEvidenceGuard(input.rawText, mode === "fallback" ? local : adversary, mode);
      const r = buildAuditResult(input,verified,[],mode,{ requestId: "eval", analyzedAt: "fixture", latencyMs: 0 });
      for (const item of r.slots.flatMap(s => s.items).filter(i => i.classification === "confirmed")) {
        confirmations++;
        const source = raw.slice(item.offset.start,item.offset.end);
        if (!source || item.verbatimQuote !== source || item.claim !== source) unquotedConfirmations++;
      }
      for (const name of blocked) {
        exclusionChecks++;
        if (r.deliverablesChecklist.some(t => clean(t.text).includes(clean(name)))) negatedItemsLeakedToChecklist++;
      }
    }
  }
  if (!confirmations || !exclusionChecks || unquotedConfirmations || negatedItemsLeakedToChecklist)
    throw new Error("Evidence checks failed");
  function audit(text: string, mode: "ai" | "fallback" = "fallback") {
    const input = normalizeInput(text);
    return buildAuditResult(input, runEvidenceGuard(text, mode === "ai" ? [] :
      buildFallbackExtractions(input).extractions, mode), [], mode, { requestId:"eval", analyzedAt:"fixture", latencyMs:0 });
  }
  const conflicts = [["Home page.", "No home page."], ["Pricing plans.", "No pricing plans."],
    ["Website with appointment inquiry form.", "Actually, do not include appointment inquiry form."],
    ["Budget ₹40000.", "No budget."]];
  const disputed = ["Budget ₹40000. Budget ₹25000.", "We need 3 pages. We need 8 pages."];
  let replyChecks = 0, deadlineChecks = 0;
  for (const [original, reply] of conflicts) {
    const next = reconcileClientReply(audit(original),audit(reply));
    if (!next.reconciliation?.summary.conflicts.length) throw new Error("Missing reply conflict");
    replyChecks++;
  }
  for (const reply of disputed) {
    const next = reconcileClientReply(audit("Website."),audit(reply));
    if (!next.scopeRisks.some(r => r.severity === "contradiction") ||
      !next.questions.some(q => q.included && q.priority === 1 && q.id.includes("-risk-")))
      throw new Error("Missing reply clarification");
    replyChecks++;
  }
  for (const cue of ["If approved", "Maybe", "Pending approval", "Subject to sign-off"]) {
    for (const mode of ["ai","fallback"] as const) {
      if (!audit(cue + ", launch by 20 January.", mode).briefFields[3].isToBeConfirmed)
        throw new Error("Conditional deadline confirmed");
      deadlineChecks++;
    }
  }
  return { requests: cases.length, runs: cases.length*2, confirmations, unquotedConfirmations, exclusionChecks,
    negatedItemsLeakedToChecklist, replyChecks, deadlineChecks };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(JSON.stringify(runEval(),null,2)+"\n");
}
