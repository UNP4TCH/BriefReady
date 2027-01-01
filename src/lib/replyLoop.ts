import type { SlotKey, VerifiedItem } from "@/types/brief";
import { sharesConcept, conflictReason } from "./scopeSense";
import { allItems, rebuildDraft, separator, type DraftResult, type ReplyConflict } from "./workbench";
export type { ReplyConflict, ReplyReconciliationSummary } from "./workbench";

const normalized = (value: string) => value.toLowerCase().replace(/\s+/g," ").trim();
const quantity = /\b\d+[- ](?:page|screen|video|template)s?\b/i;
function collides(a: VerifiedItem, b: VerifiedItem) {
  if (a.classification === "excluded" || b.classification === "excluded") {
    const [excluded, fact] = a.classification === "excluded" ? [a,b] : [b,a];
    return fact.classification !== "excluded" && (sharesConcept(fact.verbatimQuote,excluded.verbatimQuote) ||
      (fact.slot === "budget_constraints" && /\bbudget\b/i.test(excluded.verbatimQuote)));
  }
  if (a.slot !== b.slot) return false;
  if (a.slot === "core_features") return false;
  if (a.slot === "deliverables") {
    const unit = (i: VerifiedItem) => i.verbatimQuote.match(quantity)?.[0].replace(/^\d+[- ]|s$/gi,"").toLowerCase();
    return !!unit(a) && unit(a) === unit(b);
  }
  return true;
}

function updateSummary(state: DraftResult): DraftResult {
  const history = state.reconciliation!;
  const resolvedSlots = state.slots.filter((s,i) => s.status === "confirmed" &&
    history.before.slots[i].status !== "confirmed").map(s => s.slot);
  const answered = history.before.questions.filter(q => resolvedSlots.includes(q.slot) && !q.id.includes("-risk-") &&
    !state.questions.some(current => !current.resolvedByReply && current.id === q.id))
    .map(q => state.questions.find(p => p.id === q.id && p.resolvedByReply) ??
      { ...q, resolvedByReply: true, included: false });
  const ids = new Set(answered.map(q => q.id));
  return { ...state, questions: [...state.questions.filter(q => !ids.has(q.id)), ...answered],
    reconciliation: { ...history, summary: { ...history.summary, resolvedSlots,
      newExclusions: state.exclusions.filter(i => i.offset.start >= state.meta.replyStarts!.at(-1)!).map(i => i.verbatimQuote),
      stillOpenSlots: state.slots.filter(s => s.status !== "confirmed").map(s => s.slot) } } };
}

function apply(state: DraftResult, items: VerifiedItem[], resolved: Set<SlotKey>) {
  const start = state.meta.replyStarts!.at(-1)!;
  const counts = items.filter(i => i.slot === "deliverables" && i.classification === "confirmed" &&
    i.offset.start >= start && quantity.test(i.verbatimQuote));
  const next = rebuildDraft(state, items.filter(i => {
    if (!resolved.has(i.slot) || i.classification !== "unclear" || i.manuallyEdited) return true;
    if (i.offset.start >= start) return true;
    // Retire earlier quantities of the same unit, keeping unrelated design questions open.
    if (i.slot === "deliverables") return !counts.some(answer => collides(i, answer));
    return i.slot !== "budget_constraints" && i.slot !== "hard_deadline";
  }));
  return updateSummary(next);
}

export function reconcileClientReply(original: DraftResult, reply: DraftResult): DraftResult {
  if (original.reconciliation?.summary.conflicts.length) throw new Error("Resolve existing conflicts first.");
  const start = original.rawText.length + separator.length;
  const before = { ...original, reconciliation: undefined };
  const prior = allItems(original);
  const items = [...prior];
  const conflicts: ReplyConflict[] = [];
  const resolved = new Set<SlotKey>();
  const disputed = reply.scopeRisks.filter(r => r.severity === "contradiction");
  const incoming = allItems(reply);
  // ScopeSense can spot a second value the model omitted. Keep that citation open for review.
  for (const risk of disputed) {
    if (risk.code === "EXCLUDED_VS_REQUESTED") continue;
    for (const {start: pos,end,quote} of risk.quotes) {
      if (incoming.some(i => i.slot === risk.slot && i.offset.start < end && pos < i.offset.end)) continue;
      incoming.push({ id:"dispute-" + pos, slot:risk.slot, offset:{start:pos,end}, claim:quote,
        verbatimQuote:quote, source:"fallback", classification:"unclear", originalClassification:"unclear",
        manuallyEdited:false, downgradedByGuard:false, ambiguityReason:risk.message });
    }
  }
  for (const i of incoming) {
    const candidate = { ...i, id: "reply-" + start + "-" + i.id,
      offset: { start: i.offset.start + start, end: i.offset.end + start } };
    const same = (item: VerifiedItem) => normalized(item.verbatimQuote) === normalized(i.verbatimQuote);
    if (items.some(a => same(a) && a.classification === i.classification &&
      (a.slot === i.slot || i.classification === "excluded"))) continue;
    const held = i.classification === "unclear" && i.ambiguityReason === conflictReason;
    if (i.classification === "unclear" && !held) {
      items.push(candidate);
      continue;
    }
    if (i.classification === "missing") continue;
    const incompatible = prior.filter(a => ["confirmed","excluded"].includes(a.classification) && collides(a, i));
    const manual = original.briefFields.find(f => f.manuallyEdited && f.value.trim() &&
      (i.classification === "excluded" ? sharesConcept(f.value, i.verbatimQuote) :
        f.slot === i.slot && normalized(f.value) !== normalized(i.verbatimQuote)));
    if (incompatible.length || manual) {
      // A held quote can be offered for explicit acceptance, never auto-applied.
      if (held) {
        candidate.classification = "confirmed";
        candidate.ambiguityReason = undefined;
      }
      conflicts.push({ candidate, originalIds: incompatible.map(i => i.id), manualSlot: manual?.slot,
        originalQuote: manual?.value ?? incompatible.map(a => a.verbatimQuote).join("\n"), replyQuote: i.verbatimQuote });
    } else {
      if (candidate.classification === "confirmed" && disputed.some(r => r.slot === i.slot &&
          (r.quotes.some(q => q.start < i.offset.end && q.end > i.offset.start) ||
            ["budget_constraints","hard_deadline"].includes(i.slot)))) {
        candidate.classification = "unclear";
        candidate.ambiguityReason = "The client gave conflicting answers. Confirm which applies.";
      }
      items.push(candidate);
      if (candidate.classification === "confirmed") resolved.add(i.slot);
    }
  }
  return apply({ ...original, rawText: original.rawText + separator + reply.rawText,
    meta: { ...original.meta, replyStarts: [...original.meta.replyStarts ?? [], start] },
    reconciliation: { before, summary: { conflicts, resolvedSlots: [], newExclusions: [],
      stillOpenSlots: [], reconciledAt: reply.analyzedAt } } }, items, resolved);
}

export function resolveReplyConflict(state: DraftResult, id: string, accept: boolean) {
  const history = state.reconciliation;
  const conflict = history?.summary.conflicts.find(c => c.candidate.id === id);
  if (!history || !conflict) return state;
  const { candidate, originalIds, manualSlot } = conflict;
  const conflicts = history.summary.conflicts.filter(c => c !== conflict).map(c => {
    if (!accept || !(c.originalIds.some(key => originalIds.includes(key)) ||
      (manualSlot && manualSlot === c.manualSlot))) return c;
    const ids = c.originalIds.filter(key => !originalIds.includes(key));
    return { ...c, originalIds: [...ids, candidate.id], originalQuote: candidate.verbatimQuote, manualSlot: undefined };
  });
  const changed = { ...state, reconciliation: { ...history, summary: { ...history.summary, conflicts } } };
  if (!accept) return changed;
  const remaining = allItems(state).filter(i => !originalIds.includes(i.id));
  changed.briefFields = state.briefFields.map(f => f.slot === manualSlot ? { ...f, manuallyEdited: false } : f);
  return apply(changed, [...remaining, candidate], new Set(candidate.classification === "confirmed" ? [candidate.slot] : []));
}

export function undoReconciliation(state: DraftResult): DraftResult {
  return state.reconciliation?.before ?? state;
}
