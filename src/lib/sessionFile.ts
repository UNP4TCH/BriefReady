import { z } from "zod";
import { ProjectTypeSchema } from "@/types/brief";
import { DraftResultSchema, restoreReview } from "./workbench";

export const sessionKey = "briefready.session.v1";
export const Session = z.object({
  project: ProjectTypeSchema.default("auto"),
  rawText: z.string().max(200000), editing: z.boolean().default(false),
  analysisResult: DraftResultSchema.nullable(),
  activeTab: z.enum(["audit", "brief", "questions"]), activeHighlightId: z.string(), draft: z.string(),
}).strict().transform(saved => {
  const result = saved.analysisResult;
  if (!result) {
    if (saved.rawText.length > 8000) throw new Error("Input too long");
    return { ...saved, editing: false };
  }
  if (!saved.editing && saved.rawText !== result.rawText) throw new Error("Draft text mismatch");
  if (result.meta.charCount !== result.rawText.length) throw new Error("Invalid message length");
  const restored = restoreReview(result);
  if (restored.deliverablesChecklist.length !== result.deliverablesChecklist.length ||
      result.questions.some(q => q.quotedPhrase && !result.rawText.includes(q.quotedPhrase)) ||
      result.scopeRisks.some(r => r.quotes.some(q => q.end > result.rawText.length ||
        result.rawText.slice(q.start,q.end) !== q.quote))) throw new Error("Invalid evidence");
  return { ...saved, analysisResult: restored };
});
export type SavedSession = z.infer<typeof Session>;

// The digest detects accidental edits. It is not authentication. Always validate the contents too.
async function digest(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const buffer = await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(buffer), n => n.toString(16).padStart(2,"0")).join("");
}

export async function serializeSession(input: SavedSession) {
  const data = Session.parse(input);
  return JSON.stringify({ version: 1, data, checksum: await digest(data) });
}

export async function parseSessionFile(text: string) {
  if (text.length > 5_000_000) throw new Error("Session too large");
  const file = z.object({ version: z.literal(1), checksum: z.string(), data: z.unknown() }).strict().parse(JSON.parse(text));
  if (await digest(file.data) !== file.checksum) throw new Error("Session file changed");
  return Session.parse(file.data);
}
