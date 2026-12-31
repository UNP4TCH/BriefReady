import { AnalysisResultSchema, AnalyzeRequestSchema } from "@/types/brief";
import { checkRateLimit, clientIp } from "@/lib/rateLimiter";
import { normalizeInput } from "@/lib/inputNormalizer";
import { buildFallbackExtractions, scanLocal } from "@/lib/localScanner";
import { extractRequirements } from "@/lib/extractionService";
import { runEvidenceGuard } from "@/lib/evidenceGuard";
import { buildAuditResult } from "@/lib/auditEngine";

function json(body: unknown, status: number, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

const maxBytes = 32 * 1024;
const requestSchema = AnalyzeRequestSchema.strict();

async function readRequest(request: Request) {
  const tooLarge = () => json({ error: "Request exceeds 32 KB." }, 413);
  const invalid = () => json({ error: "Send JSON with only rawText containing 5 to 8,000 characters." }, 400);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return json({ error: "Content-Type must be application/json." }, 415);
  if (Number(request.headers.get("content-length")) > maxBytes) return tooLarge();
  if (!request.body) return invalid();
  const reader = request.body.getReader();
  const bytes = new Uint8Array(maxBytes);
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (size + chunk.value.byteLength > maxBytes) {
        void reader.cancel().catch(() => {});
        return tooLarge();
      }
      bytes.set(chunk.value, size);
      size += chunk.value.byteLength;
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size));
    const parsed = requestSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : invalid();
  } catch {
    return invalid();
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const start = performance.now();
  const limit = checkRateLimit(clientIp(request.headers));
  if (!limit.allowed) {
    return json({ error: "Too many requests. Please retry later.", retryAfter: limit.retryAfter },
      429, { "Retry-After": String(limit.retryAfter) });
  }

  const body = await readRequest(request);
  if (body instanceof Response) return body;
  const input = normalizeInput(body.rawText);
  const scan = scanLocal(input);
  const response = await extractRequirements(input.rawText, scan);
  const signals = scan.vagueMatches.length + scan.concreteAnchors.length + scan.negationSpans.length;
  const extraction = response.ok && !response.data.extractions.length && signals
    ? { ok: false as const, reason: "EMPTY_AI_EXTRACTION" } : response;
  const mode = extraction.ok ? "ai" : "fallback";
  const candidates = extraction.ok ? extraction.data.extractions : buildFallbackExtractions(input, scan).extractions;
  const guarded = runEvidenceGuard(input.rawText, candidates, mode, body.selectedProjectType);
  const result = buildAuditResult(input, guarded, extraction.ok ? extraction.data.suggestedQuestions : [], mode, {
    selectedProjectType: body.selectedProjectType, requestId: crypto.randomUUID(), analyzedAt: new Date().toISOString(), latencyMs: 0,
    fallbackReason: extraction.ok ? undefined : extraction.reason,
  });
  result.meta.latencyMs = Math.round(performance.now() - start);
  return json(AnalysisResultSchema.parse(result), 200);
}
