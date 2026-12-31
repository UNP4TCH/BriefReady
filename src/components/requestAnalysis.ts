import type { ProjectType } from "@/types/brief";

export class Limited extends Error {}
export async function requestAnalysis(rawText: string, selectedProjectType: ProjectType, localOnly: boolean,
  signal: AbortSignal, reason = "LOCAL_ONLY") {
  const { analyzeLocally, AnalysisResultSchema } = await import("./review");
  if (localOnly) return analyzeLocally(rawText, selectedProjectType, reason);
  const response = await fetch("/api/analyze", { method: "POST", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rawText, selectedProjectType }) });
  if (response.status === 429) {
    const retry = Number(response.headers.get("Retry-After"));
    throw new Limited(retry > 0 && Number.isFinite(retry) ? "Request limit reached. Retry in " + retry + " seconds."
      : "Request limit reached. Please retry later or run local analysis.");
  }
  if (!response.ok) throw new Error("Analysis failed. Your message is still here. Please try again.");
  return AnalysisResultSchema.parse(await response.json());
}
