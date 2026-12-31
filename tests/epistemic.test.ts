import { expect, test } from "vitest";
import { audit } from "./fixtures";
import { changeProfile, overrideItem } from "@/lib/workbench";
import { parseSessionFile, serializeSession } from "@/lib/sessionFile";
import { reconcileClientReply, resolveReplyConflict } from "@/lib/replyLoop";
import { formatMarkdownBrief, formatPlainTextBrief } from "@/lib/exportFormatter";

const budget = "Budget is ₹40,000. Budget is ₹65,000.";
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
