import { expect, test } from "vitest";
import { audit, feature } from "./fixtures";
import { SEVEN_SLOTS, type LlmExtractedItem, type SlotKey } from "@/types/brief";
import { normalizeInput } from "@/lib/inputNormalizer";
import { buildFallbackExtractions, scanLocal } from "@/lib/localScanner";
import { quoteOffsets, runEvidenceGuard } from "@/lib/evidenceGuard";
import { buildAuditResult } from "@/lib/auditEngine";
import { formatEmailQuestions, formatMarkdownBrief, formatPlainTextBrief, formatWhatsAppQuestions } from "@/lib/exportFormatter";
import { overrideItem, restoreReview, DraftResultSchema } from "@/lib/workbench";
import { detectPII, redactPII } from "@/lib/piiDetector";

function fact(slot: SlotKey, quote: string): LlmExtractedItem {
  return { ...feature(quote), slot };
}

test.each([
  ["Online payments are not needed.", "Online payments"],
  ["A blog is out of scope.", "blog"],
  ["Login is excluded.", "Login"],
  ["payment gateway nahi chahiye", "payment gateway"],
  ["A contact form is not required.", "contact form"],
  ["The contact form should be excluded.", "contact form"],
  ["Login is unnecessary.", "Login"],
  ["We do not need extra modules, i.e. online payments", "online payments"],
  ["Do not include:\ncontact form.", "contact form"],
  ["Out of scope:\n- cart\n- contact form\n- login", "contact form"],
])("both paths exclude %s", (raw, quote) => {
  for (const r of [audit(raw), audit(raw, [feature(quote)])]) {
    expect(r.exclusions.some(e => e.claim.includes(quote))).toBe(true);
    expect(r.deliverablesChecklist).toEqual([]);
    expect(r.briefFields.every(f => f.isToBeConfirmed)).toBe(true);
  }
});

test.each(["exclude", "excluded", "out of scope", "omit", "remove", "drop", "neither", "nor", "cant",
  "wont", "doesnt", "didnt", "unnecessary", "not required", "not needed", "nahi chahiye"])(
  "blocks %s before feature", cue => {
    expect(audit(cue + " contact form").deliverablesChecklist).toEqual([]);
  });

test.each(["No blog, just a contact form", "No blog, a contact form is essential.",
  "Do not include:\n- blog\n\ncontact form", "Exclude:\nblog\nRequired:\ncontact form"])(
  "positive pivot ends exclusion in %s", text => {
    const r = audit(text);
    expect(r.exclusions.map(i => i.claim).join(" ")).toMatch(/blog/i);
    expect(r.exclusions.map(i => i.claim).join(" ")).not.toMatch(/contact form/i);
    expect(r.deliverablesChecklist.map(t => t.text)).toEqual(["contact form"]);
  });

test.each(["12 January", "12 Jan", "May 15", "15 May", "May 2026", "2026-01-15", "2 weeks"])(
  "date or timeframe is not a negation or range: %s", date => {
    const r = audit("No later than " + date);
    expect(r.exclusions).toHaveLength(0);
    expect(r.briefFields[3].value).toBe(date);
  });

test("not sure about budget is uncertainty", () => {
  const r = audit("Not sure about budget");
  expect(r.slots[4].status).toBe("unclear");
  expect(r.exclusions).toHaveLength(0);
});

test.each([["app", "appeal"], ["blog", "blogger"], ["app", "webapp"]])("reject partial %s in %s", (q, word) => {
  expect(audit("We need an " + word + " page.", [feature(q)]).quarantined[0].reason).toBe("QUOTE_NOT_FOUND");
});

test.each(["  ", "\n", "\t", " "])("conflicting normalized occurrences %j", space => {
  const raw = "Build a contact form. Actually, no contact" + space + "form.";
  expect(quoteOffsets(raw, "CONTACT FORM")).toHaveLength(2);
  for (const r of [audit(raw), audit(raw, [feature("contact form")])]) {
    expect(r.deliverablesChecklist).toHaveLength(0);
    expect(r.briefFields[1].isToBeConfirmed).toBe(true);
    expect(r.exclusions.length).toBeGreaterThan(0);
  }
});

test("one website quote cannot confirm seven slots", () => {
  const r = audit("Build a website", SEVEN_SLOTS.map(s => fact(s, "website")));
  expect(r.confirmedSlotCount).toBe(1);
  expect(r.deliverablesChecklist.map(t => t.text)).toEqual(["website"]);
  expect(r.briefFields.slice(1).every(f => f.isToBeConfirmed)).toBe(true);
});

test.each(["Our old website cost ₹50,000.", "Our website previously cost ₹50,000.",
  "It currently costs ₹50,000.", "Last year we paid ₹50,000.", "This used to cost ₹50,000.",
  "March 10 was our previous launch.", "Our previous launch was 12 Jan."])("historical: %s", raw => {
  const r = audit(raw);
  expect(r.confirmedSlotCount).toBe(0);
  expect(r.slots.some(s => s.status === "unclear")).toBe(true);
});

test.each(["1 modern website", "modern 4-page website", "Build 1 modern website quickly"])(
  "mixed scope separates concrete facts in %s", raw => {
    for (const r of [audit(raw), audit(raw, [fact("deliverables", raw)])]) {
      expect(r.slots[0].items.some(i => i.classification === "unclear" && i.verbatimQuote.includes("modern"))).toBe(true);
      expect(r.briefFields[0].value).toContain("website");
      expect(formatMarkdownBrief(r)).not.toMatch(/modern|quickly/i);
    }
  });

test.each(["may look good", "stunning design", "modern 2026", "beautiful page"])("vague quote %s", q => {
  const r = audit(q, [fact("deliverables", q)]);
  expect(r.slots[0].status).toBe("unclear");
  expect(r.deliverablesChecklist).toEqual([]);
});

test.each(["may", "could", "ideally", "nice to have", "tbd", "probably", "potentially", "tentatively"])(
  "modal or uncertain context %s", word => {
    expect(audit(word + " contact form").slots[1].status).toBe("unclear");
  });

test.each(["around Rs. 50,000", "about INR 50,000", "~₹50,000", "approx. ₹50,000"])(
  "approximate amount %s is unclear", text => {
    const r = audit(text);
    expect(r.slots[4].status).toBe("unclear");
    expect(r.briefFields[4].value).toBe("To be confirmed");
  });

test.each(["[10:42 PM, 28/12/2026] No Stress Studio:", "28/12/2026, 10:42 AM - No Stress Studio:",
  "28/12/2026, 10:42 AM - Modern Website Studio:"])("ignore WhatsApp prefix %s", prefix => {
  const raw = prefix + " Contact form";
  const input = normalizeInput(raw);
  const scan = scanLocal(input);
  expect(input.hasWhatsAppTimestamps).toBe(true);
  expect(scan.vagueMatches).toEqual([]);
  expect(scan.negationSpans).toEqual([]);
  expect(scan.concreteAnchors.map(i => i.phrase)).toEqual(["Contact form"]);
  expect(audit(raw).slots[1].items[0].offset.start).toBe(raw.indexOf("Contact"));
  expect(audit(raw, [fact("hard_deadline", "28/12/2026")]).confirmedSlotCount).toBe(0);
});

test("repetition cannot starve facts or exclusions", () => {
  const raw = "modern ".repeat(75) + "website. Contact form. No blog.";
  const result = audit(raw);
  expect(buildFallbackExtractions(normalizeInput(raw)).extractions).toHaveLength(4);
  expect(result.deliverablesChecklist).toHaveLength(2);
  expect(result.exclusions).toHaveLength(1);
});

test("negation quarantine and manual replacement cannot create contradictory tasks", () => {
  const r = audit("No online payments.", [feature("online payments"), feature("cart")]);
  for (const blocked of r.quarantined) {
    const next = overrideItem(r, blocked.id, "unclear", "online payments");
    expect(next).toBe(r);
    expect(next.deliverablesChecklist).toEqual([]);
  }
});

test("edited field remains a non-exportable conflict draft after demotion and restore", () => {
  const r = audit("Contact form.");
  Object.assign(r.briefFields[1], { manuallyEdited: true, value: "Sales form" });
  const changed = overrideItem(r, r.slots[1].items[0].id, "missing");
  const next = restoreReview(DraftResultSchema.parse(changed));
  const field = next.briefFields[1];
  expect(field).toMatchObject({ needsReconfirmation: true, value: "Sales form", isToBeConfirmed: true });
  for (const format of [formatMarkdownBrief, formatPlainTextBrief]) expect(format(next)).not.toContain("Sales form");
  Object.assign(field, { needsReconfirmation: false, isToBeConfirmed: false });
  expect(formatPlainTextBrief(next)).toContain("Sales form");
});

test("deduplicate nested checklist quotes in either order", () => {
  const terms = [feature("contact form"), feature("contact form and a blog")];
  for (const sequence of [terms, terms.slice().reverse()]) {
    const r = audit("A contact form and a blog.", sequence);
    expect(r.deliverablesChecklist.map(t => t.text)).toEqual(["contact form and a blog"]);
  }
});

test("questions reconcile open slots while preserving explicit edits", () => {
  const r = audit("Website. Launch ASAP.");
  Object.assign(r.questions[0], { manuallyEdited: true, question: "Keep this?" });
  const id = r.slots[3].items[0].id;
  const next = overrideItem(r, id, "confirmed");
  expect(next.questions.some(q => q.slot === "hard_deadline")).toBe(false);
  expect(next.questions.some(q => q.question === "Keep this?")).toBe(true);
  const missing = overrideItem(next, id, "missing");
  expect(missing.questions.some(q => q.slot === "hard_deadline")).toBe(true);
  expect(missing.questions.length).toBeGreaterThanOrEqual(5);
  expect(missing.questions.length).toBeLessThanOrEqual(8);
});

test("AI question premises and options never reach outgoing copy", () => {
  const input = normalizeInput("Make it modern");
  const guarded = runEvidenceGuard(input.rawText, [fact("deliverables", "modern")]);
  const r = buildAuditResult(input, guarded, [{ slot: "deliverables", priority: 2, quotedPhrase: "modern",
    question: "For the modern site, can we confirm the agreed 50 pages?", options: ["Already approved"] }],
    "ai", { requestId: "test", analyzedAt: "test", latencyMs: 0 });
  for (const format of [formatEmailQuestions, formatWhatsAppQuestions]) {
    const text = format(r.questions, "Demo");
    expect(text).toContain("modern");
    expect(text).not.toMatch(/50 pages|Already approved/);
  }
});

test.each(["₹5000000", "Rs. 5000000", "$1000000", "INR 500000", "Order 9876543210", "ID 9876543210", "10000000"])(
  "preserve non-phone numbers %s", text => {
    expect(detectPII(text).hasPhone).toBe(false);
    expect(redactPII(text)).toBe(text);
  });

test.each(["415.555.2671", "+91\u00a098765\u00a043210", "+1 (415) 555-2671"])("redact %s", text => {
  expect(redactPII(text)).toBe("[PHONE_REDACTED]");
});

test("restore rejects corrupt evidence and slot identities, recomputes derived fields", () => {
  const r = audit("Website.");
  r.confirmedSlotCount = 7;
  r.briefFields[0].value = "Fabricated";
  expect(restoreReview(r).confirmedSlotCount).toBe(1);
  expect(restoreReview(r).briefFields[0].value).toBe("Website");
  const corrupt = structuredClone(r);
  corrupt.slots[0].items[0].offset.end = 2000;
  expect(() => restoreReview(corrupt)).toThrow();
  r.slots[1].slot = "deliverables";
  expect(() => restoreReview(r)).toThrow();
});

test("a broad model quote cannot extend an exclusion across a positive pivot", () => {
  const text = "No blog, just a contact form";
  const result = audit(text, [feature(text), feature("contact form")]);
  expect(result.exclusions.map(i => i.claim)).toEqual(["No blog"]);
  expect(result.deliverablesChecklist.map(t => t.text)).toEqual(["contact form"]);
});

test("trailing negation applies to every member of a subject list", () => {
  const text = "Contact form, login and payments are not needed.";
  const r = audit(text, [feature("contact form"), feature("login"), feature("payments")]);
  expect(r.deliverablesChecklist).toEqual([]);
  expect(r.exclusions).toHaveLength(1);
});

test("invalid ISO dates require clarification", () => {
  expect(audit("Launch 2026-02-30").slots[3].status).toBe("unclear");
});

test("an edited handover question replaces its template even after restoration", () => {
  const r = audit("Contact form.");
  const question = r.questions.find(q => q.slot === "hosting_handover")!;
  Object.assign(question, { manuallyEdited: true, question: "Who will host the project?" });
  const changed = overrideItem(r, r.slots[1].items[0].id, "missing");
  const restored = restoreReview(changed);
  expect(restored.questions.filter(q => q.slot === "hosting_handover")).toEqual([question]);
});
