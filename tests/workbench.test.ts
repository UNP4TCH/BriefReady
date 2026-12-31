import { expect, test } from "vitest";
import { audit, feature } from "./fixtures";
import { overrideItem, sliceHighlights } from "@/lib/workbench";
import type { Classification, VerifiedItem } from "@/types/brief";

const base = audit("Build a website").slots[0].items[0];
function span(start: number, end: number, classification: Classification, id = "test"): VerifiedItem {
  return { ...base, classification, offset: { start, end }, id };
}

test("partial and nested overlaps preserve the exact UTF-16 input", () => {
  const text = "📎 a\nb  cde";
  const pieces = sliceHighlights(text, [span(5, 9, "unclear"), span(0, 7, "confirmed"), span(6, 8, "excluded")]);
  expect(pieces.map(p => p.text).join("")).toBe(text);
  expect(pieces.map(p => [p.start, p.item?.classification])).toEqual([
    [0, "confirmed"], [5, "unclear"], [6, "excluded"], [8, "unclear"], [9, undefined],
  ]);
});

test("longer wins tied starts, invalid and missing spans are skipped", () => {
  const pieces = sliceHighlights("abcde", [span(0, 2, "confirmed"), span(0, 5, "confirmed", "long"),
    span(-1, 2, "excluded"), span(2, 6, "excluded"), span(2, 2, "excluded"), span(0, 5, "missing")]);
  expect(pieces).toHaveLength(1);
  expect(pieces[0].item?.id).toBe("long");
});

test("manual changes recalculate the slot, checklist, verdict and brief without mutating input", () => {
  const original = audit("Website. Contact form. Launch 20 Jan. ₹45000.");
  const id = original.slots[1].items[0].id;
  const changed = overrideItem(original, id, "missing");
  expect(original.confirmedSlotCount).toBe(4);
  expect(changed.confirmedSlotCount).toBe(3);
  expect(changed.readinessVerdict).toBe("not_ready");
  expect(changed.slots[1].status).toBe("missing");
  expect(changed.slots[1].items[0].manuallyEdited).toBe(true);
  expect(changed.briefFields[1].value).toBe("To be confirmed");
  expect(changed.deliverablesChecklist).toHaveLength(1);
  const restored = overrideItem(overrideItem(changed, id, "unclear"), id, "confirmed");
  expect(restored.readinessVerdict).toBe("partially_scoped");
  expect(restored.briefFields[1].value).toBe("Contact form");
  expect(restored.deliverablesChecklist).toHaveLength(2);
});

test("one remaining confirmed fact keeps a mixed slot confirmed", () => {
  const r = audit("Website. Home page.");
  expect(overrideItem(r, r.slots[0].items[0].id, "unclear").confirmedSlotCount).toBe(1);
});

test("promotion needs source evidence and never auto-confirms or copies invented claims", () => {
  const r = audit("Add search", [feature("invented cart")]);
  const id = r.quarantined[0].id;
  expect(overrideItem(r, id, "unclear")).toBe(r);
  const next = overrideItem(r, id, "unclear", "search");
  expect(next.quarantined).toHaveLength(0);
  expect(next.slots[1].items[0]).toMatchObject({ claim: "search", classification: "unclear", manuallyEdited: true });
  expect(next.deliverablesChecklist).toEqual([]);
});
