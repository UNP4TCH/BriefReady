import { expect, test } from "vitest";
import { audit } from "./fixtures";
import { DraftResultSchema, overrideItem } from "@/lib/workbench";
import { formatMarkdownBrief, formatPlainTextBrief, formatWhatsAppQuestions,
  formatEmailQuestions, formatSingleQuestion } from "@/lib/exportFormatter";

test("both brief exports preserve edited, checked, added and deleted tasks across an override", () => {
  const result = audit("Website. Contact form. Launch ASAP. No blog.");
  result.projectTitle = "Clinic";
  Object.assign(result.briefFields[0], { manuallyEdited: true, value: "Agreed scope" });
  const tasks = result.deliverablesChecklist;
  tasks[0].text = "Updated task";
  tasks[0].checked = true;
  tasks.splice(1, 1);
  tasks.push({ id: "manual", text: "New task", checked: false, manuallyAdded: true });
  const next = overrideItem(result, result.slots[3].items[0].id, "confirmed");
  for (const text of [formatMarkdownBrief(next), formatPlainTextBrief(next)]) {
    for (const value of ["Clinic", "Agreed scope", "[x] Updated task", "[ ] New task", "ASAP", "No blog"])
      expect(text).toContain(value);
    expect(text).toContain("Core Features\nContact form");
    expect(text.split("Deliverables Checklist")[1]).not.toContain("Contact form");
  }
});

test("a demoted fact leaves automatic scope and checklist, without losing manual entries", () => {
  const result = audit("Website. Contact form.");
  result.deliverablesChecklist.push({ id: "manual", text: "User task", checked: true, manuallyAdded: true });
  const next = overrideItem(result, result.slots[1].items[0].id, "unclear");
  expect(next.briefFields[1].isToBeConfirmed).toBe(true);
  expect(formatMarkdownBrief(next)).not.toContain("Contact form");
  expect(formatPlainTextBrief(next)).toContain("[x] User task");
});

test("email and WhatsApp include only selected edits after reclassification", () => {
  const r = audit("Website. Launch ASAP.");
  const [first, second] = r.questions;
  Object.assign(first, { question: "Which assets?", manuallyEdited: true, options: ["Logo", "Other"] });
  second.included = false;
  const { questions } = overrideItem(r, r.slots[3].items[0].id, "confirmed");
  for (const format of [formatEmailQuestions, formatWhatsAppQuestions]) {
    const message = format(questions, "Clinic");
    expect(message).toContain(formatSingleQuestion(first));
    expect(message).not.toContain(second.question);
    expect(format(questions.map(q => ({ ...q, included: false })), "Clinic")).toBe("");
  }
});

test("demoted edits stay private until reconfirmed, while deleted tasks stay deleted", () => {
  const r = audit("Website. Contact form.");
  const id = r.slots[0].items[0].id;
  Object.assign(r.deliverablesChecklist[0], { text: "Revised task", checked: true });
  const paused = overrideItem(r, id, "missing");
  expect(formatMarkdownBrief(paused)).not.toContain("Revised task");
  const restored = overrideItem(DraftResultSchema.parse(JSON.parse(JSON.stringify(paused))), id, "confirmed");
  expect(formatPlainTextBrief(restored)).toContain("[x] Revised task");
  restored.deliverablesChecklist = [];
  const again = overrideItem(overrideItem(restored, id, "unclear"), id, "confirmed");
  expect(again.deliverablesChecklist).toEqual([]);
});
