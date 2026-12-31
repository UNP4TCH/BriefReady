import { expect, test } from "vitest";
import { audit, feature } from "./fixtures";
import { normalizeInput } from "@/lib/inputNormalizer";
import { samplePresets } from "@/data/samplePresets";
import { detectProjectType } from "@/lib/projectProfiles";
import { isRelevant } from "@/lib/evidenceGuard";
import { scanLocal } from "@/lib/localScanner";
import { maskPII, restorePII } from "@/lib/piiDetector";
import { changeProfile, DraftResultSchema, restoreReview } from "@/lib/workbench";
import { reconcileClientReply, resolveReplyConflict, undoReconciliation } from "@/lib/replyLoop";
import { formatWhatsAppQuestions } from "@/lib/exportFormatter";

test.each(samplePresets)("preset $id has a profile and all source offsets", sample => {
  const r = audit(sample.text);
  expect(r.meta.resolvedProjectType).toBe(sample.projectTypeHint);
  for (const i of [...r.slots.flatMap(s => s.items),...r.exclusions]) {
    expect(r.rawText.slice(i.offset.start,i.offset.end)).toBe(i.verbatimQuote);
  }
  expect(r.questions.length).toBeGreaterThanOrEqual(5);
  expect(r.questions.length).toBeLessThanOrEqual(8);
});

test.each(["no later than","not later than","by","before","on or before"])("hard date %s with approximate cost", cue => {
  const raw = "Our old website cost ₹65,000. Budget is around Rs. 40,000 and we need it live " + cue +
    " 20 January.\nPlease keep it focused — online payments are not needed.\nDo not include:\n- Blog section\n- Customer login accounts";
  const r = audit(raw,[{ ...feature("20 January"), slot: "hard_deadline" }]);
  expect(r.engineMode).toBe("ai");
  expect(r.briefFields[3].value).toBe("20 January");
  expect(r.exclusions.map(i => i.verbatimQuote)).toEqual(["online payments are not needed","Blog section","Customer login accounts"]);
  expect(r.exclusions.every(i => i.source === "fallback")).toBe(true);
  expect(r.deliverablesChecklist).toEqual([]);
});

test("domain relevance, switching, preserving edits", () => {
  expect(detectProjectType("Web app with SSO")).toBe("web_app");
  expect(detectProjectType("Write my speech")).toBe("other");
  expect(isRelevant("deliverables","microsite","website")).toBe(true);
  expect(isRelevant("hosting_handover","TestFlight","mobile_app")).toBe(true);
  expect(isRelevant("core_features","SSO","web_app")).toBe(true);
  expect(isRelevant("content_assets_owner","CSV","dashboard_data")).toBe(true);
  expect(isRelevant("deliverables","4K","video_design")).toBe(true);
  expect(isRelevant("deliverables","4K","other")).toBe(false);
  const r = audit("Build a website");
  Object.assign(r.questions[0], { manuallyEdited:true, question:"Custom question?" });
  Object.assign(r.briefFields[1], { manuallyEdited:true, value:"Custom field" });
  const next = changeProfile(r,"dashboard_data");
  expect(next.slots[1].label).toBe("Core Metrics & Views");
  expect(next.briefFields[1].value).toBe("Custom field");
  expect(next.questions.some(q => q.question === "Custom question?")).toBe(true);
  expect(next.questions.some(q => q.question.includes("data sources"))).toBe(true);
});

test.each([
  ["Need a blog. No blog.", "EXCLUDED_VS_REQUESTED"],
  [samplePresets[3].text, "EXCLUDED_VS_REQUESTED"],
  ["3-page website and 8 pages", "CONFLICTING_COUNTS"],
  ["3-page website (Home, About, Services, Portfolio, Contact)", "CONFLICTING_COUNTS"],
  ["By 10 Jan. Deadline 25 Feb.", "CONFLICTING_DATES_OR_BUDGETS"],
  ["Budget ₹20000. Budget ₹40000.", "CONFLICTING_DATES_OR_BUDGETS"],
  ["Need a 5-page website ASAP.", "URGENT_TIMELINE_BROAD_SCOPE"],
  ["Premium design, affordable.", "AMBITION_WITHOUT_ANCHORS"],
])("ScopeSense %s", (text, code) => {
  const r = audit(text);
  const risk = r.scopeRisks.find(r => r.code === code)!;
  expect(risk).toBeDefined();
  for (const c of risk.quotes) expect(text.slice(c.start,c.end)).toBe(c.quote);
  expect(risk.message).not.toMatch(/₹|hours|impossible|cheap/i);
  if (risk.severity === "contradiction") expect(r.questions.some(q => q.priority === 1 &&
    risk.quotes.every(c => q.question.includes(c.quote)))).toBe(true);
});

test("no conflicting dates or budgets from historical context", () => {
  expect(audit("March 10 was our previous launch. Launch 10 June. Our old website cost ₹25000. Budget ₹40000.").scopeRisks).toEqual([]);
});

test.each(["jaldi chahiye","simple sa","sasta","zyada mehenga nahi","badhiya","kam budget"])("Hinglish %s", phrase => {
  const scan = scanLocal(normalizeInput(phrase));
  expect(scan.vagueMatches[0].phrase).toBe(phrase);
  expect(scan.negationSpans).toHaveLength(0);
});

test.each(["blog mat dalna","blog mat lagana","blog ki zarurat nahi","blog chahiye nahi","bina blog"])("Hinglish negative %s", text => {
  expect(audit(text).exclusions[0].claim).toContain("blog");
  expect(audit(text,[feature("blog")]).deliverablesChecklist).toHaveLength(0);
});

test("reply resolves questions, deduplicates facts, appends exclusions and restores with undo", () => {
  const r = audit("Website. No payments.");
  const next = reconcileClientReply(r,audit("Website. Contact form. Budget ₹25000. No login."));
  expect(next.briefFields[4]).toMatchObject({source:"reply",value:"₹25000",isToBeConfirmed:false});
  expect(next.exclusions).toHaveLength(2);
  expect(next.deliverablesChecklist.map(t => t.text)).toEqual(["Website","Contact form"]);
  const answered = next.questions.find(q => q.resolvedByReply)!;
  expect(answered.included).toBe(false);
  expect(formatWhatsAppQuestions(next.questions,"Test")).not.toContain(answered.question);
  const restored = restoreReview(DraftResultSchema.parse(JSON.parse(JSON.stringify(next))));
  expect(restored.questions.some(q => q.resolvedByReply)).toBe(true);
  expect(undoReconciliation(restored)).toEqual(r);
});

test.each([["Budget ₹40000.","Budget ₹25000.",4],["Launch 20 January.","Launch 5 February.",3],
  ["Contact form.","No contact form.",1]] as const)("reply conflict %s", (original,reply,index) => {
  const r = audit(original);
  const next = reconcileClientReply(r,audit(reply));
  const id = next.reconciliation!.summary.conflicts[0].candidate.id;
  expect(next.briefFields[index].value).toBe(r.briefFields[index].value);
  const kept = resolveReplyConflict(next,id,false);
  expect(restoreReview(kept).briefFields[index].value).toBe(r.briefFields[index].value);
  const accepted = resolveReplyConflict(next,id,true);
  expect(restoreReview(accepted).briefFields[index].value).toBe(audit(reply).briefFields[index].value);
  expect(accepted.deliverablesChecklist).toHaveLength(0);
  expect(undoReconciliation(accepted)).toEqual(r);
});

test("reversible masking protects IDs, amounts, and existing tokens", () => {
  const text = "a@example.com +91 98765 43210 ₹5000000";
  const { masked,map } = maskPII(text);
  expect(masked).toBe("EMAIL_1 PHONE_1 ₹5000000");
  expect(restorePII(masked,map)).toBe(text);
  expect(maskPII("EMAIL_1 a@b.co").masked).toBe("EMAIL_1 EMAIL_2");
});


test("contradictory blog section is held back even when the negative uses a shorter noun", () => {
  const r = audit(samplePresets[3].text);
  expect(r.deliverablesChecklist.map(t => t.text).join(" ")).not.toMatch(/blog/i);
  expect(r.scopeRisks.some(r => r.code === "EXCLUDED_VS_REQUESTED")).toBe(true);
});
