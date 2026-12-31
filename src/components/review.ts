import "./configureValidation";
import type { ProjectType } from "@/types/brief";
import { buildAuditResult } from "@/lib/auditEngine";
import { normalizeInput } from "@/lib/inputNormalizer";
import { buildFallbackExtractions } from "@/lib/localScanner";
import { runEvidenceGuard } from "@/lib/evidenceGuard";
export { Session, parseSessionFile, serializeSession } from "@/lib/sessionFile";

export { AnalysisResultSchema } from "@/types/brief";
export { default } from "./SplitWorkbench";

export function analyzeLocally(rawText: string, selectedProjectType: ProjectType = "auto", reason = "RATE_LIMIT") {
  const input = normalizeInput(rawText);
  const start = performance.now();
  const guard = runEvidenceGuard(input.rawText, buildFallbackExtractions(input).extractions, "fallback", selectedProjectType);
  return buildAuditResult(input, guard, [], "fallback", {
    requestId: crypto.randomUUID(), analyzedAt: new Date().toISOString(), fallbackReason: reason, selectedProjectType,
    latencyMs: Math.round(performance.now() - start),
  });
}
