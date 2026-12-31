import { test, expect } from "vitest";
import { audit, feature } from "./fixtures";
import { reconcileClientReply, resolveReplyConflict, undoReconciliation } from "@/lib/replyLoop";
import { sharesConcept } from "@/lib/scopeSense";
import { maskPII, restorePII } from "@/lib/piiDetector";
import { quoteOffsets } from "@/lib/evidenceGuard";
import { restoreReview } from "@/lib/workbench";
import { evidenceStats } from "@/data/evidenceStats";
import { runEval } from "../scripts/runEval";

const date = { ...feature("20 January"), slot: "hard_deadline" as const };
test.each(["If approved","If we agree","Maybe","Pending approval","Assuming approval","Subject to approval",
  "Possibly","Probably","Might","Expect a delay","Tentative"])("preserves %s before a comma", cue => {
  const raw = cue + ", launch by 20 January.";
  for (const mock of [undefined, [], [date]]) {
    expect(audit(raw,mock).briefFields[3].isToBeConfirmed).toBe(true);
  }
});
test("AI uncertainty wins even on an otherwise hard date", () => {
  const r = audit("Launch by 20 January.", [{ ...date, classification:"unclear" }]);
  expect(r.slots[3].items).toMatchObject([{ classification:"unclear",source:"ai" }]);
});
test("second date uses its own context", () => {
  const r = audit("By 20 January, maybe 25 January");
  expect(r.slots[3].items.find(i => i.claim === "25 January")?.classification).toBe("unclear");
});
test.each(["delivered","completed","built","launched","paid","had"])("past-year %s is not current", verb => {
  const text = "We " + verb + " it no later than 15 January 2024. Need a new website.";
  expect(audit(text).briefFields[3].isToBeConfirmed).toBe(true);
  expect(audit(text,[]).briefFields[3].isToBeConfirmed).toBe(true);
});
test("historical figures stay out of current budget", () => {
  const r = audit("Our 2024 website was ₹65,000. New budget ₹40,000.");
  expect(r.briefFields[4].value).toBe("₹40,000");
  expect(r.scopeRisks).toEqual([]);
});
test.each(["Build a website for 3 days by 20 January","For 2 weeks by 20 January",
  "Phase 1 budget is ₹50,000 and phase 2 budget is ₹80,000.",
  "Deadline for design is 10 Jan and final launch is 25 Jan.",
  "3-page website. Our team can contact the shop about pricing.", "Need a blogger. No blog."])("no false contradiction %s", raw => {
  expect(audit(raw).scopeRisks.filter(r => r.severity === "contradiction")).toEqual([]);
});
test.each([", "," / "," "])("tight page-list citation %s", separator => {
  const list = ["Home","About","Services","Contact","Pricing"].join(separator);
  const r = audit("3-page website (" + list + "). Our team can contact the shop about pricing.");
  expect(r.scopeRisks[0].quotes[1].quote).toBe(list);
});
test("deduplicates exclusions without losing source occurrences", () => {
  const r = audit("Do not include:\n- Blog\n- Blog",[feature("Blog")]);
  expect(r.exclusions).toHaveLength(1);
  expect(quoteOffsets(r.rawText,r.exclusions[0].claim)).toHaveLength(2);
});
test.each([["Home page.","No home page."],["Website with appointment inquiry form.","Actually, do not include appointment inquiry form."],
  ["Pricing plans.","No pricing plans."],["Budget ₹40000.","No budget."]])("explicit exclusion conflicts with %s", (raw,reply) => {
  const original = audit(raw);
  const next = reconcileClientReply(original,audit(reply));
  expect(next.reconciliation!.summary.conflicts.length).toBeGreaterThan(0);
  expect(next.deliverablesChecklist).toEqual(original.deliverablesChecklist);
  expect(undoReconciliation(next)).toEqual(original);
  expect(audit(raw + " " + reply).scopeRisks.some(r => r.code === "EXCLUDED_VS_REQUESTED")).toBe(true);
});
test.each(["no","not","do not include","don't need","without","exclude","out of scope","bina"])("whole phrase %s", cue => {
  expect(sharesConcept("Home page",cue + " home page")).toBe(true);
  expect(sharesConcept("blogger",cue + " blog")).toBe(false);
});
test.each(["mat dalna","mat lagana","zarurat nahi","nahi chahiye"])("suffix %s", cue => {
  expect(sharesConcept("Pricing plans","pricing plans " + cue)).toBe(true);
});
test.each(["Budget ₹40000. Budget ₹25000.","We need 3 pages. We need 8 pages."])("reply dispute %s", raw => {
  const next = reconcileClientReply(audit("Website."),audit(raw));
  expect(next.scopeRisks).toHaveLength(1);
  expect(next.questions.filter(q => q.priority === 1 && q.id.includes("-risk-") && q.included)).toHaveLength(1);
  expect(next.questions.some(q => q.resolvedByReply)).toBe(false);
  expect(next.briefFields[4].isToBeConfirmed).toBe(true);
  expect(next.deliverablesChecklist.map(t => t.text)).toEqual(["Website"]);
  expect(restoreReview(next).scopeRisks).toEqual(next.scopeRisks);
});
test.each([["Budget is ₹45,000.","Budget is ₹55,000. Also budget is ₹65,000.",4,"₹65,000"],
  ["By 5 Jan.","By 10 Jan. By 25 Jan.",3,"25 Jan"]] as const)("replace sequential conflicts %s", (raw,reply,index,value) => {
  const original = audit(raw);
  const next = reconcileClientReply(original,audit(reply));
  const [first,second] = next.reconciliation!.summary.conflicts;
  const one = resolveReplyConflict(next,first.candidate.id,true);
  expect(one.reconciliation!.summary.conflicts[0].originalIds).toContain(first.candidate.id);
  const two = resolveReplyConflict(one,second.candidate.id,true);
  expect(two.briefFields[index].value).toBe(value);
  expect(two.scopeRisks).toEqual([]);
  expect(undoReconciliation(two)).toEqual(original);
});
test("page quantity leaves the style question open", () => {
  const next = reconcileClientReply(audit("Build a modern website."),audit("4 pages."));
  expect(next.questions.some(q => q.quotedPhrase === "modern" && q.included && !q.resolvedByReply)).toBe(true);
});
test("resolved history is separate from active questions", () => {
  const next = reconcileClientReply(audit("Website."),audit("4 pages. Contact form. Launch 10 Jan. Budget ₹30000. We provide copy. Deploy to Vercel. Mobile + desktop sign off."));
  expect(next.questions.filter(q => !q.resolvedByReply)).toHaveLength(5);
  expect(next.questions.filter(q => q.resolvedByReply && !q.included)).toHaveLength(6);
});
test.each(["Bina Desai","Bina needs","Bina wants","Bina asked","Bina is","Bina has","Bina said","for Bina","from Bina","by Bina"])("name %s", phrase => {
  const r = audit(phrase + " a website.");
  expect(r.exclusions).toEqual([]);
  expect(r.briefFields[0].value).toBe("website");
});
test.each(["ke","wali","wala",",","aur","and",""])("Bina login %s website", join => {
  const r = audit("Bina login " + join + " website chahiye.");
  expect(r.exclusions.map(i => i.claim)).toEqual(["Bina login"]);
  expect(r.briefFields[0].value).toBe("website");
});
test("PII maps span original and reply without mutating previous maps", () => {
  const first = maskPII("Website. a@example.org 9876543210");
  const second = maskPII("Budget ₹30000. b@example.org 9876543211 a@example.org",first.map);
  expect(first.map.size).toBe(2);
  expect(second.masked).toBe("Budget ₹30000. EMAIL_2 PHONE_2 EMAIL_1");
  const r = reconcileClientReply(audit(first.masked),audit(second.masked));
  expect(restorePII(r.rawText,second.map)).toBe("Website. a@example.org 9876543210\n\n── Client reply ──\nBudget ₹30000. b@example.org 9876543211 a@example.org");
  expect(maskPII("x".repeat(7993) + " a@b.co").masked.length).toBeGreaterThan(8000);
});
test.each(["call","phone","tel","mob","mobile","whatsapp","contact","reach me","number"])("phone cue %s", cue => {
  expect(maskPII(cue + " 1234567890").masked).toBe(cue + " PHONE_1");
});
test("unicode emails, phones, prices and identifiers", () => {
  expect(maskPII("Mail a@example.org or sales@bücher.de, call 9876543210. ₹5000000").masked)
    .toBe("Mail EMAIL_1 or EMAIL_2, call PHONE_1. ₹5000000");
  const safe = "₹5000000 Rs. 40,000 Order 1234567";
  expect(maskPII(safe).masked).toBe(safe);
  for (const prefix of ["₹","Rs","INR","$","€","£","budget","cost","price","order","invoice","id","#"])
    expect(maskPII(prefix + " 9876543210").map.size).toBe(0);
});
test("published corpus denominators are current", () => expect(runEval()).toEqual(evidenceStats.eval));

test("conditional before we and a comma survives the clause pivot", () => {
  expect(audit("If approved, we launch by 20 January.",[]).briefFields[3].isToBeConfirmed).toBe(true);
});
test("a conflicting amount omitted by the model still needs clarification", () => {
  const reply = audit("Budget ₹40000. Budget ₹25000.",[{ ...feature("₹40000"),slot:"budget_constraints" }]);
  const merged = reconcileClientReply(audit("Website."),reply);
  expect(merged.briefFields[4].isToBeConfirmed).toBe(true);
  expect(merged.scopeRisks[0].quotes.map(q => q.quote)).toEqual(["₹40000","₹25000"]);
});
