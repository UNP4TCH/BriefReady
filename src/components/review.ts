import "./configureValidation";
import { ProjectTypeSchema, type ProjectType } from "@/types/brief";
import { z } from "zod";
import { buildAuditResult } from "@/lib/auditEngine";
import { normalizeInput } from "@/lib/inputNormalizer";
import { buildFallbackExtractions } from "@/lib/localScanner";
import { runEvidenceGuard } from "@/lib/evidenceGuard";
import { DraftResultSchema, restoreReview } from "@/lib/workbench";

export { AnalysisResultSchema } from "@/types/brief";
export { default } from "./SplitWorkbench";

export const Session = z.object({
  project: ProjectTypeSchema.default("auto"),
  rawText: z.string().max(200000), editing: z.boolean().default(false),
  analysisResult: DraftResultSchema.nullable(),
  activeTab: z.enum(["audit", "brief", "questions"]), activeHighlightId: z.string(), draft: z.string(),
}).transform(saved => {
  const result = saved.analysisResult;
  if (!result) return { ...saved, editing: false };
  if (!saved.editing && saved.rawText !== result.rawText) throw new Error("Draft text mismatch");
  return { ...saved, analysisResult: restoreReview(result) };
});

export function analyzeLocally(rawText: string, selectedProjectType: ProjectType = "auto", reason = "RATE_LIMIT") {
  const input = normalizeInput(rawText);
  const start = performance.now();
  const guard = runEvidenceGuard(input.rawText, buildFallbackExtractions(input).extractions, "fallback", selectedProjectType);
  return buildAuditResult(input, guard, [], "fallback", {
    requestId: crypto.randomUUID(), analyzedAt: new Date().toISOString(), fallbackReason: reason, selectedProjectType,
    latencyMs: Math.round(performance.now() - start),
  });
}
