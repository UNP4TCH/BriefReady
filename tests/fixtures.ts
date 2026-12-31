import { normalizeInput } from "@/lib/inputNormalizer";
import { buildFallbackExtractions } from "@/lib/localScanner";
import { runEvidenceGuard } from "@/lib/evidenceGuard";
import { buildAuditResult } from "@/lib/auditEngine";
import type { LlmExtractedItem } from "@/types/brief";

export function audit(text: string, mock?: LlmExtractedItem[]) {
  const input = normalizeInput(text);
  const mode = mock ? "ai" : "fallback";
  const guard = runEvidenceGuard(input.rawText, mock ?? buildFallbackExtractions(input).extractions, mode);
  return buildAuditResult(input, guard, [], mode, { requestId: "test", analyzedAt: "2026-12-31", latencyMs: 0 });
}

export function feature(quote: string, claim = quote): LlmExtractedItem {
  return { slot: "core_features", classification: "confirmed", claim, verbatimQuote: quote };
}
