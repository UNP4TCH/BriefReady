import { pathToFileURL } from "node:url";
import { samplePresets } from "../src/data/samplePresets";
import { normalizeInput } from "../src/lib/inputNormalizer";
import { buildFallbackExtractions } from "../src/lib/localScanner";
import { runEvidenceGuard } from "../src/lib/evidenceGuard";
import { buildAuditResult } from "../src/lib/auditEngine";
import { evidenceStats } from "../src/data/evidenceStats";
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
  return { requests: cases.length, runs: cases.length*2, confirmations, unquotedConfirmations, exclusionChecks,
    negatedItemsLeakedToChecklist, automatedTests: evidenceStats.tests, roundOne: evidenceStats.roundOne };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(JSON.stringify(runEval(),null,2)+"\n");
}
