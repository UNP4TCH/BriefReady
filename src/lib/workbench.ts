import { z } from "zod";
import { AnalysisResultSchema, BriefFieldSchema, DeliverableChecklistItemSchema, SEVEN_SLOTS, type ClientQuestion, type SlotAudit, type VerifiedItem } from "@/types/brief";
import { buildAuditResult, checklistFacts } from "./auditEngine";
import { normalizeInput } from "./inputNormalizer";
import { isNegatedQuote, resolveQuoteOffset } from "./evidenceGuard";

const priority = { excluded: 3, unclear: 2, confirmed: 1, missing: 0 };

export function sliceHighlights(text: string, items: VerifiedItem[]) {
  const spans = items.filter(({ offset: { start, end }, classification }) =>
    classification !== "missing" && Number.isInteger(start) && Number.isInteger(end) &&
    start >= 0 && start < end && end <= text.length
  ).sort((a, b) => a.offset.start - b.offset.start || b.offset.end - a.offset.end);
  const boundaries = [...new Set([0, text.length, ...spans.flatMap(i => [i.offset.start, i.offset.end])])]
    .sort((a, b) => a - b);
  const pieces: { start: number; text: string; item?: VerifiedItem }[] = [];
  for (const [index, start] of boundaries.slice(0, -1).entries()) {
    let item: VerifiedItem | undefined;
    for (const span of spans) {
      if (span.offset.start > start) break;
      if (span.offset.end > start && (!item || priority[span.classification] > priority[item.classification])) item = span;
    }
    const value = text.slice(start, boundaries[index + 1]);
    const last = pieces.at(-1);
    if (last && last.item === item) last.text += value;
    else pieces.push({ start, text: value, item });
  }
  return pieces;
}

// Browser-only history. Demoted tasks stay out of the active checklist and all exports.
export const DraftResultSchema = AnalysisResultSchema.extend({
  briefFields: z.array(BriefFieldSchema.extend({ needsReconfirmation: z.boolean().optional() })).length(7),
  pausedTasks: z.record(z.string(), DeliverableChecklistItemSchema.nullable()).optional(),
});

export type DraftResult = z.infer<typeof DraftResultSchema>;

function reconcileQuestions(previous: ClientQuestion[], generated: ClientQuestion[]) {
  const edits = previous.filter(q => q.manuallyEdited);
  const sameTopic = (a: ClientQuestion, b: ClientQuestion) =>
    a.slot === b.slot && a.priority === b.priority && a.quotedPhrase === b.quotedPhrase &&
    (a.id === b.id || a.question === b.question);
  const fresh = generated.filter(q => !edits.some(e => sameTopic(e, q))).map(q => ({
    ...q, included: previous.find(p => sameTopic(p, q))?.included ?? true,
  }));
  const covered = new Set(edits.map(q => q.slot));
  const first = fresh.filter(q => {
    if (covered.has(q.slot)) return false;
    covered.add(q.slot);
    return true;
  });
  return [...edits, ...first, ...fresh.filter(q => !first.includes(q))]
    .slice(0, 8).sort((a, b) => a.priority - b.priority);
}

export function overrideItem(state: DraftResult, id: string, status: SlotAudit["status"], replacement?: string) {
  const items = state.slots.flatMap(s => s.items).concat(state.exclusions);
  const blocked = state.quarantined.find(q => q.id === id);
  if (blocked) {
    // Promotion opens review only. An unmatched claim has no source offset.
    const offset = resolveQuoteOffset(state.rawText, replacement ?? blocked.verbatimQuote);
    if (!offset || status !== "unclear" || blocked.reason === "NEGATION_CONFLICT" ||
      isNegatedQuote(state.rawText, replacement ?? blocked.verbatimQuote)) return state;
    const quote = state.rawText.slice(offset.start, offset.end);
    items.push({ id: "review-" + id, slot: blocked.slot, claim: quote, verbatimQuote: quote,
      offset, originalClassification: blocked.attemptedClassification, classification: "unclear",
      manuallyEdited: true, source: "manual", ambiguityReason: blocked.explanation, downgradedByGuard: false });
  }
  const target = items.find(i => i.id === id);
  if (target && status === "confirmed" && isNegatedQuote(state.rawText, target.verbatimQuote)) return state;
  const updated = items.map(i => i.id === id && i.classification !== "excluded"
    ? { ...i, classification: status, manuallyEdited: true } : i);
  const next: DraftResult = buildAuditResult(normalizeInput(state.rawText), {
    verified: updated, quarantined: state.quarantined.filter(q => q.id !== id),
  }, [], state.engineMode, { ...state, latencyMs: state.meta.latencyMs });
  for (const slot of next.slots) {
    slot.items.push(...updated.filter(i => i.slot === slot.slot && i.classification === "missing"));
  }
  // A typed field belongs to the editor. Classification changes only regenerate untouched fields.
  next.briefFields = next.briefFields.map(field => {
    const previous = state.briefFields.find(f => f.slot === field.slot);
    if (!previous?.manuallyEdited) return field;
    const conflict = previous.needsReconfirmation ||
      (target?.slot === field.slot && target.classification === "confirmed" && status !== "confirmed");
    return { ...previous, unclearNote: field.unclearNote, needsReconfirmation: !!conflict,
      isToBeConfirmed: !!conflict || !previous.value.trim() };
  });
  const eligible = new Set(next.deliverablesChecklist.map(t => t.linkedItemId));
  const previousFacts = new Set(checklistFacts(items).map(i => i.id));
  const pausedTasks = { ...state.pausedTasks };
  for (const fact of items) {
    if (!previousFacts.has(fact.id) || eligible.has(fact.id)) continue;
    // null remembers an explicit deletion across demotion and later reconfirmation.
    pausedTasks[fact.id] = state.deliverablesChecklist.find(t => t.linkedItemId === fact.id) ?? null;
  }
  next.deliverablesChecklist = [
    ...state.deliverablesChecklist.filter(t => t.manuallyAdded || eligible.has(t.linkedItemId)),
    ...next.deliverablesChecklist.flatMap(t => {
      const key = t.linkedItemId;
      if (!key || previousFacts.has(key)) return [];
      const saved = pausedTasks[key];
      delete pausedTasks[key];
      return saved === null ? [] : [saved ?? t];
    }),
  ];
  return { ...next, pausedTasks, projectTitle: state.projectTitle, questions: reconcileQuestions(state.questions, next.questions) };
}

export function restoreReview(saved: DraftResult): DraftResult {
  const items = saved.slots.flatMap(slot => slot.items);
  const verified = [...items, ...saved.exclusions];
  if (saved.rawText.length > 8000 || saved.slots.some((slot, index) => slot.slot !== SEVEN_SLOTS[index] ||
    saved.briefFields[index].slot !== slot.slot ||
    slot.items.some(i => i.slot !== slot.slot || i.classification === "excluded")) ||
    saved.exclusions.some(i => i.classification !== "excluded") ||
    new Set(verified.map(i => i.id)).size !== verified.length ||
    verified.some(({ offset, verbatimQuote, classification }) =>
      offset.start >= offset.end || offset.end > saved.rawText.length ||
      saved.rawText.slice(offset.start, offset.end) !== verbatimQuote ||
      (classification === "confirmed" && isNegatedQuote(saved.rawText, verbatimQuote)))) {
    throw new Error("Inconsistent saved evidence");
  }
  const rebuilt = buildAuditResult(normalizeInput(saved.rawText), { verified, quarantined: saved.quarantined },
    [], saved.engineMode, { ...saved, latencyMs: saved.meta.latencyMs });
  for (const slot of rebuilt.slots) {
    slot.items.push(...items.filter(i => i.slot === slot.slot && i.classification === "missing"));
  }
  const allowed = new Set(rebuilt.deliverablesChecklist.map(t => t.linkedItemId));
  return {
    ...rebuilt, projectTitle: saved.projectTitle, pausedTasks: saved.pausedTasks,
    briefFields: rebuilt.briefFields.map((f, i) => saved.briefFields[i].manuallyEdited ? saved.briefFields[i] : f),
    deliverablesChecklist: saved.deliverablesChecklist.filter(t => t.manuallyAdded || allowed.has(t.linkedItemId)),
    questions: reconcileQuestions(saved.questions, rebuilt.questions),
  };
}
