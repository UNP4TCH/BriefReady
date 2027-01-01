import { expect, test } from "vitest";
import { audit } from "./fixtures";
import { changeProfile, overrideItem } from "@/lib/workbench";
import { parseSessionFile, serializeSession } from "@/lib/sessionFile";
import { reconcileClientReply, resolveReplyConflict, undoReconciliation } from "@/lib/replyLoop";
import { formatMarkdownBrief, formatPlainTextBrief } from "@/lib/exportFormatter";

const budget = "Budget is ₹40,000. Budget is ₹65,000.";
const pages = "3-page website... actually 8 pages.";

test("client confirmation retires competing counts and budgets through rebuild, import and Undo", async () => {
  const before = audit(pages + " " + budget);
  expect(before.scopeRisks).toHaveLength(2);
  const next = reconcileClientReply(before, audit("Confirm 8 pages and a budget of INR 80000."));
  const analysisResult = changeProfile(next, "website");
  const file = await serializeSession({ rawText: next.rawText, analysisResult, project: "website", editing: false,
    activeTab: "audit", activeHighlightId: "", draft: "" });
  for (const result of [next, analysisResult, (await parseSessionFile(file)).analysisResult!]) {
    expect(result.scopeRisks).toEqual([]);
    expect(result.confirmedSlotCount).toBe(2);
    expect(result.readinessVerdict).toBe("not_ready");
    for (const [index, quote] of [[0, "8 pages"], [4, "INR 80000"]] as const) {
      expect(result.slots[index].status).toBe("confirmed");
      expect(result.briefFields[index]).toMatchObject({ source: "reply", isToBeConfirmed: false });
      expect(result.briefFields[index].value).toContain(quote);
    }
    const tasks = result.deliverablesChecklist.map(t => t.text);
    expect(tasks).toContain("8 pages");
    expect(tasks).not.toContain("3-page");
    expect(undoReconciliation(result).scopeRisks).toEqual(before.scopeRisks);
  }
  expect(before.briefFields[0].isToBeConfirmed).toBe(true);
});

test.each([[pages, "deliverables"], [budget, "budget_constraints"],
  ["Launch by 10 Jan. Launch by 25 Jan.", "hard_deadline"]])("ask once about %s", (raw, slot) => {
  const r = audit(raw);
  const questions = r.questions.filter(q => q.slot === slot);
  expect(questions).toHaveLength(1);
  expect(questions[0].priority).toBe(1);
  for (const q of r.scopeRisks[0].quotes) expect(questions[0].question).toContain(q.quote);
  for (const gap of r.slots.filter(s => s.status === "missing"))
    expect(r.questions.some(q => q.slot === gap.slot)).toBe(true);
});

test.each([
  [budget, "budget_constraints", "₹40,000", "₹65,000"],
  ["Launch by 10 Jan. Launch by 25 Jan.", "hard_deadline", "10 Jan", "25 Jan"],
] as const)("hold conflicting facts across rebuild and import: %s", async (rawText, slot, first, second) => {
  const initial = audit(rawText);
  const analysisResult = changeProfile(initial, "website");
  const file = await serializeSession({ rawText, analysisResult, project: "website", editing: false,
    activeTab: "audit", activeHighlightId: "", draft: "" });
  for (const result of [initial, analysisResult, (await parseSessionFile(file)).analysisResult!]) {
    expect(result.scopeRisks[0].code).toBe("CONFLICTING_DATES_OR_BUDGETS");
    expect(result.slots.find(s => s.slot === slot)?.status).toBe("unclear");
    expect(result.briefFields.find(f => f.slot === slot)?.isToBeConfirmed).toBe(true);
    expect(result.confirmedSlotCount).toBe(0);
    expect(result.questions.some(q => q.priority === 1 && q.question.includes(first) && q.question.includes(second))).toBe(true);
  }
});

test("a page count contradicted by named pages stays out of the checklist", () => {
  const r = audit("Need 3-page website (Home, About, Services, Contact, Pricing).");
  expect(r.scopeRisks[0].code).toBe("CONFLICTING_COUNTS");
  expect(r.slots[0].status).toBe("unclear");
  expect(r.slots[0].items.find(i => i.verbatimQuote.includes("3-page"))?.classification).toBe("unclear");
  expect(r.deliverablesChecklist.some(t => t.text.includes("3-page"))).toBe(false);
});

test("a manual choice releases only the chosen value", () => {
  const r = audit(budget);
  const chosen = r.slots[4].items[0];
  const next = changeProfile(overrideItem(r, chosen.id, "confirmed"), "mobile_app");
  expect(next.scopeRisks).toEqual([]);
  expect(next.briefFields[4].value).toBe(chosen.verbatimQuote);
  expect(next.slots[4].status).toBe("confirmed");
});

test.each([true, false])("reply decision survives rebuild: accept %s", accept => {
  const r = reconcileClientReply(audit("Budget is ₹40,000."), audit("Budget is ₹65,000."));
  const id = r.reconciliation!.summary.conflicts[0].candidate.id;
  const next = changeProfile(resolveReplyConflict(r, id, accept), "website");
  expect(next.scopeRisks).toEqual([]);
  expect(next.briefFields[4].value).toBe(accept ? "₹65,000" : "₹40,000");
});

test.each([formatMarkdownBrief, formatPlainTextBrief])("export provenance %p", format => {
  const r = audit("Website. Contact form. Launch ASAP.");
  expect(format(r)).not.toContain("Provenance:");
  const next = overrideItem(r, r.slots[3].items[0].id, "confirmed");
  Object.assign(next.briefFields[0], { manuallyEdited: true, value: "Custom scope" });
  Object.assign(next.deliverablesChecklist[0], { manuallyEdited: true, text: "Edited task" });
  next.deliverablesChecklist.push({ id: "new", checked: false, manuallyAdded: true, text: "Extra" });
  const output = format(next);
  for (const part of ["Custom scope [Manually edited]", "ASAP [Manually confirmed — verify with client]",
    "Edited task [Manually edited]", "Extra [Added manually]", "Provenance:"]) expect(output).toContain(part);
  expect(output).not.toContain("Contact form [");
});
