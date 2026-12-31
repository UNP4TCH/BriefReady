import { expect, test } from "vitest";
import { normalizeInput } from "@/lib/inputNormalizer";
import { scanLocal } from "@/lib/localScanner";
import samplePresets from "./fixtures/phase5-presets.json";
import { detectPII, redactPII } from "@/lib/piiDetector";

test("preserves spaces, Unicode and offsets after CRLF ingestion", () => {
  const input = normalizeInput(" 📱 \r\n  MODERN   website ");
  expect(input.rawText).toBe(" 📱 \n  MODERN   website ");
  expect(input.lineCount).toBe(2);
  expect(input.cleanedForMatch).toBe("📱 modern website");
  const [hit] = scanLocal(input).vagueMatches;
  expect(input.rawText.slice(hit.start, hit.end)).toBe("MODERN");
});

test("WhatsApp timestamps aren't deadlines", () => {
  const input = normalizeInput(samplePresets[3].text);
  expect(input.hasWhatsAppTimestamps).toBe(true);
  expect(scanLocal(input).concreteAnchors.some(a => a.slot === "hard_deadline")).toBe(false);
});

test("finds currency, page count and dates", () => {
  expect(scanLocal(normalizeInput("4-page site ₹50,000 by 25 January")).concreteAnchors
    .map(a => a.phrase)).toEqual(["4-page", "₹50,000", "25 January"]);
});

test("detects and redacts contacts locally", () => {
  const text = "contact@acme.in or +91 98765 43210";
  expect(detectPII(text)).toEqual({ hasEmail: true, hasPhone: true });
  expect(redactPII(text)).toBe("[EMAIL_REDACTED] or [PHONE_REDACTED]");
  expect(detectPII("No contacts")).toEqual({ hasEmail: false, hasPhone: false });
});
