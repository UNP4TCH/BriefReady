import { z } from "zod";
import { AnalysisResultSchema, BriefFieldSchema, SlotKeySchema, VerifiedItemSchema, type ProjectType, type SlotKey, DeliverableChecklistItemSchema, SEVEN_SLOTS, type ClientQuestion, type SlotAudit, type VerifiedItem } from "@/types/brief";
import { buildAuditResult, checklistFacts } from "./auditEngine";
import { normalizeInput } from "./inputNormalizer";
import { runEvidenceGuard, isNegatedQuote, resolveQuoteOffset } from "./evidenceGuard";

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
const Task = DeliverableChecklistItemSchema.extend({ manuallyEdited: z.boolean().optional() });
const Snapshot = AnalysisResultSchema.extend({
  briefFields: z.array(BriefFieldSchema.extend({ needsReconfirmation: z.boolean().optional() })).length(7),
  deliverablesChecklist: z.array(Task),
  pausedTasks: z.record(z.string(), Task.nullable()).optional(),
});

const conflictSchema = z.object({
  originalIds: z.array(z.string()), originalQuote: z.string(), replyQuote: z.string(),
  candidate: VerifiedItemSchema, manualSlot: SlotKeySchema.optional(),
});
const summarySchema = z.object({
  resolvedSlots: z.array(SlotKeySchema), newExclusions: z.array(z.string()), conflicts: z.array(conflictSchema),
  stillOpenSlots: z.array(SlotKeySchema), reconciledAt: z.string(),
});
export type ReplyConflict = z.infer<typeof conflictSchema>;
export type ReplyReconciliationSummary = z.infer<typeof summarySchema>;
export const DraftResultSchema = Snapshot.extend({
  reconciliation: z.object({ before: Snapshot, summary: summarySchema }).optional(),
});
export type DraftResult = z.infer<typeof DraftResultSchema>;

function reconcileQuestions(previous: ClientQuestion[], generated: ClientQuestion[]) {
  const resolved = previous.filter(q => q.resolvedByReply && !generated.some(g => g.id === q.id));
  const edits = previous.filter(q => q.manuallyEdited && !q.resolvedByReply);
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
    .slice(0, 8).sort((a, b) => a.priority - b.priority).concat(resolved);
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
  if (target && status === "confirmed" && isNegatedQuote(evidenceSegment(state, target.offset.start), target.verbatimQuote)) return state;
  const updated = items.map(i => i.id === id && i.classification !== "excluded"
    ? { ...i, classification: status, manuallyEdited: true,
        ambiguityReason: status === "confirmed" ? undefined : i.ambiguityReason } : i);
  return rebuildDraft({ ...state, quarantined: state.quarantined.filter(q => q.id !== id) }, updated,
    target?.classification === "confirmed" && status !== "confirmed" ? target.slot : undefined);
}

export function allItems(state: DraftResult) {
  return state.slots.flatMap(s => s.items).concat(state.exclusions);
}

export function changeProfile(state: DraftResult, selectedProjectType: ProjectType) {
  return rebuildDraft({ ...state, meta: { ...state.meta, selectedProjectType } }, allItems(state));
}

export function rebuildDraft(state: DraftResult, updated: VerifiedItem[], demoted?: SlotKey) {
  const items = allItems(state);
  const next: DraftResult = buildAuditResult(normalizeInput(state.rawText), {
    verified: updated, quarantined: state.quarantined,
  }, [], state.engineMode, { ...state, latencyMs: state.meta.latencyMs });
  for (const slot of next.slots) {
    slot.items.push(...updated.filter(i => i.slot === slot.slot && i.classification === "missing"));
  }
  // A typed field belongs to the editor. Classification changes only regenerate untouched fields.
  next.briefFields = next.briefFields.map(field => {
    const previous = state.briefFields.find(f => f.slot === field.slot);
    if (!previous?.manuallyEdited) return field;
    const conflict = previous.needsReconfirmation ||
      demoted === field.slot;
    return { ...previous, label: field.label, unclearNote: field.unclearNote, needsReconfirmation: !!conflict,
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
  return { ...next, reconciliation: state.reconciliation, pausedTasks, projectTitle: state.projectTitle, questions: reconcileQuestions(state.questions, next.questions) };
}

export const separator = "\n\n── Client reply ──\n";
export function evidenceSegment(saved: DraftResult, start: number) {
  const offsets = saved.meta.replyStarts ?? [];
  const from = offsets.filter(n => n <= start).at(-1) ?? 0;
  const to = offsets.find(n => n > start);
  return saved.rawText.slice(from, to ? to - separator.length : undefined);
}

export function restoreReview(saved: DraftResult, strictMetrics = false): DraftResult {
  const items = saved.slots.flatMap(slot => slot.items);
  const verified = [...items, ...saved.exclusions];
  const starts = saved.meta.replyStarts ?? [];
  const invalidSegment = [0, ...starts].some((pos,i) => {
    const end = starts[i] === undefined ? saved.rawText.length : starts[i] - separator.length;
    return end <= pos || end - pos > 8000 || (pos && saved.rawText.slice(pos - separator.length,pos) !== separator);
  });
  const history = saved.reconciliation;
  if (history) {
    const before = restoreReview(history.before, strictMetrics);
    if (!saved.rawText.startsWith(history.before.rawText + separator) ||
        starts.at(-1) !== history.before.rawText.length + separator.length ||
        history.summary.conflicts.some(({ candidate: c, replyQuote, originalIds }) =>
          c.claim !== replyQuote || c.offset.end <= c.offset.start || !["confirmed","excluded"].includes(c.classification) ||
          c.offset.start < starts.at(-1)! || c.offset.end > saved.rawText.length ||
          c.verbatimQuote !== replyQuote || saved.rawText.slice(c.offset.start,c.offset.end) !== replyQuote ||
          originalIds.some(id => !verified.some(i => i.id === id)))) throw new Error("Invalid reconciliation");
    saved = { ...saved, reconciliation: { ...history, before } };
  }
  if (invalidSegment || saved.slots.some((slot, index) => slot.slot !== SEVEN_SLOTS[index] ||
    saved.briefFields[index].slot !== slot.slot ||
    slot.items.some(i => i.slot !== slot.slot || i.classification === "excluded")) ||
    saved.exclusions.some(i => i.classification !== "excluded") ||
    new Set(verified.map(i => i.id)).size !== verified.length ||
    verified.some(({ offset, verbatimQuote, classification, claim }) =>
      claim !== verbatimQuote || starts.some(pos => offset.start < pos && offset.end > pos - separator.length) ||
      offset.start >= offset.end || offset.end > saved.rawText.length ||
      saved.rawText.slice(offset.start, offset.end) !== verbatimQuote ||
      (classification === "confirmed" && isNegatedQuote(evidenceSegment(saved, offset.start), verbatimQuote)))) {
    throw new Error("Inconsistent saved evidence");
  }
  const candidates = history?.summary.conflicts.map(c => c.candidate) ?? [];
  for (const i of [...verified, ...candidates]) {
    if (i.manuallyEdited || i.classification === "missing") continue;
    const segment = evidenceSegment(saved, i.offset.start);
    const from = starts.filter(n => n <= i.offset.start).at(-1) ?? 0;
    const { verified: checked } = runEvidenceGuard(segment, [{ ...i, classification: i.classification }],
      "fallback", saved.meta.selectedProjectType);
    if (i.classification === "confirmed" && !checked.some(f => f.classification === "confirmed" &&
      f.offset.start + from === i.offset.start && f.verbatimQuote === i.verbatimQuote))
      throw new Error("Unverified saved confirmation");
  }
  const rebuilt = buildAuditResult(normalizeInput(saved.rawText), { verified, quarantined: saved.quarantined },
    [], saved.engineMode, { ...saved, latencyMs: saved.meta.latencyMs });
  if (strictMetrics && (saved.confirmedSlotCount !== rebuilt.confirmedSlotCount || saved.readinessVerdict !== rebuilt.readinessVerdict ||
    saved.slots.some((s,i) => s.status !== rebuilt.slots[i].status))) throw new Error("Inconsistent readiness");
  for (const slot of rebuilt.slots) {
    slot.items.push(...items.filter(i => i.slot === slot.slot && i.classification === "missing"));
  }
  const allowed = new Map(rebuilt.deliverablesChecklist.map(t => [t.linkedItemId,t]));
  const pausedTasks = saved.pausedTasks && Object.fromEntries(Object.entries(saved.pausedTasks).map(([id,t]) => {
    const item = items.find(i => i.id === id);
    if (!item) return [id, null]; // Superseded by an accepted client reply.
    if (t && t.linkedItemId !== id) throw new Error("Invalid paused task");
    return [id, !t || t.manuallyEdited ? t : { ...t, text: item.verbatimQuote }];
  }));
  return {
    ...rebuilt, reconciliation: saved.reconciliation, projectTitle: saved.projectTitle, pausedTasks,
    briefFields: rebuilt.briefFields.map((f, i) => saved.briefFields[i].manuallyEdited ? saved.briefFields[i] : f),
    deliverablesChecklist: saved.deliverablesChecklist.filter(t => t.manuallyAdded || allowed.has(t.linkedItemId))
      .map(t => t.manuallyAdded || t.manuallyEdited ? t : { ...allowed.get(t.linkedItemId)!, checked: t.checked }),
    questions: reconcileQuestions(saved.questions, rebuilt.questions),
  };
}
