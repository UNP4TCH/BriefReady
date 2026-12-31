import { expect, test } from "vitest";
import { hasPrecedingNegation, resolveQuoteOffset } from "@/lib/evidenceGuard";
import { audit, feature } from "./fixtures";

test("repeated text with conflicting context is not confirmed", () => {
  const result = audit("Add search. Actually no search.", [feature("search")]);
  expect(result.deliverablesChecklist).toEqual([]);
});

test("normalized quote maps back to exact source", () => {
  const raw = "🗒️ Add Contact \n FORM.";
  const offset = resolveQuoteOffset(raw, "contact form")!;
  expect(raw.slice(offset.start, offset.end)).toBe("Contact \n FORM");
  expect(resolveQuoteOffset("abc", " ")).toBeNull();
});

test("quarantines hallucinations and blank claims", () => {
  const result = audit("Add search", [feature("Stripe checkout and 10 pages"), feature("search", "  ")]);
  expect(result.quarantined.map(q => q.reason)).toEqual(["QUOTE_NOT_FOUND", "EMPTY_CLAIM"]);
  expect(result.deliverablesChecklist).toEqual([]);
  expect(result.briefFields.every(f => f.isToBeConfirmed)).toBe(true);
});

test("real quote cannot legitimize invented details", () => {
  const result = audit("Add search", [feature("search", "search and Stripe")]);
  expect(result.deliverablesChecklist.map(t => t.text)).toEqual(["search"]);
  expect(result.briefFields[1].value).toBe("search");
});

test.each(["no online payments", "We do not want online payments", "We don’t need online payments or a blog"])("blocks %s", text => {
  const result = audit(text, [feature("online payments")]);
  expect(result.quarantined[0].reason).toBe("NEGATION_CONFLICT");
  expect(result.exclusions[0].verbatimQuote).toContain("online payments");
  expect(result.deliverablesChecklist).toEqual([]);
});

test("five-word boundary stops at punctuation", () => {
  for (const [prefix, expected] of [["no a b c d ", true], ["no a b c d e ", false], ["no blog; add ", false]] as const)
    expect(hasPrecedingNegation(prefix, prefix.length)).toBe(expected);
});

test.each(["modern", "modern and polished design"])("downgrades %s", text => {
  const result = audit(text, [feature(text)]);
  expect(result.slots[1].items[0]).toMatchObject({ classification: "unclear", downgradedByGuard: true });
  expect(result.deliverablesChecklist).toEqual([]);
});
