import { expect, test } from "vitest";
import { formatEmailQuestions, formatMarkdownBrief, formatPlainTextBrief,
  formatSingleQuestion, formatWhatsAppQuestions } from "@/lib/exportFormatter";
import { audit } from "./fixtures";

test("exports edited fields, exclusions and checked items", () => {
  const r = audit("Website. No blog.");
  r.briefFields[0].value = "Edited scope";
  r.deliverablesChecklist[0].checked = true;
  r.deliverablesChecklist[0].text = "Edited task";
  for (const output of [formatMarkdownBrief(r), formatPlainTextBrief(r)]) {
    expect(output).toContain("Edited scope");
    expect(output).toContain("[x] Edited task");
    expect(output).toContain("No blog");
    expect(output).toContain("To be confirmed");
  }
  expect(formatMarkdownBrief(r)).toContain("## Deliverables");
  expect(formatPlainTextBrief(r)).not.toContain("##");
});

test("only included questions and current options are sent", () => {
  const { questions } = audit("Website");
  for (const q of questions) q.included = false;
  expect(formatEmailQuestions(questions, "Demo")).toBe("");
  Object.assign(questions[1], { included: true, question: "Edited?", options: ["Yes", "Other"] });
  expect(formatSingleQuestion(questions[1])).toBe("Edited?\n  a) Yes\n  b) Other");
  expect(formatWhatsAppQuestions(questions, "Demo")).toContain("• Edited?");
  const email = formatEmailQuestions(questions, "Demo");
  expect(email).toContain("1. Edited?");
  expect(email).not.toContain(questions[0].question);
});
