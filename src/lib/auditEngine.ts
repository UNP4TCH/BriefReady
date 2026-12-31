import {
  AnalysisResultSchema, SEVEN_SLOTS, SLOT_META,
  type AnalysisResult, type ClientQuestion, type LlmSuggestedQuestion,
  type SlotAudit, type SlotKey,
} from "@/types/brief";
import type { GuardedResult } from "./evidenceGuard";
import type { NormalizedInput } from "./inputNormalizer";
import { vagueMatches } from "./localScanner";

const templates: Record<SlotKey, [string, ...string[]]> = {
  deliverables: ["Which deliverables and quantities should the quote cover?"],
  core_features: ["Which features must work at launch?"],
  hard_deadline: ["What delivery schedule do you need?", "Fixed date (please specify)", "Flexible timing"],
  content_assets_owner: ["Who will supply the copy and images?", "Your team", "Our team", "Shared"],
  hosting_handover: ["Who should handle hosting and deployment?", "Your team", "Our team"],
  budget_constraints: ["What spending limit or technical constraints should we work within?"],
  definition_of_done: ["How will you decide the work is complete?", "Acceptance checklist", "Review rounds (specify count)"],
};

const labels = { 1: "Scope Blocker", 2: "Vague Term", 3: "Handover & Sign Off" } as const;

function questionsFor(slots: SlotAudit[]) {
  const questions: ClientQuestion[] = [];
  const seen = new Set<string>();
  function add(slot: SlotKey, priority: 1 | 2 | 3, question: string, choices: string[], topic: string, quotedPhrase?: string) {
    const key = question.trim().toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const options = choices.filter(c => !/^other$/i.test(c.trim())).slice(0, 3);
    if (options.length) options.push("Other");
    questions.push({ id: "q-" + slot + "-" + topic, slot, priority, priorityLabel: labels[priority],
      question, options, quotedPhrase, included: true, manuallyEdited: false });
  }
  for (const { slot, status, items } of slots) {
    const priority = ["hosting_handover", "budget_constraints", "definition_of_done"].includes(slot) ? 3 : 1;
    const [prompt, ...choices] = templates[slot];
    if (status === "missing") add(slot, priority, prompt, choices, "missing");
    for (const item of items.filter(i => i.classification === "unclear")) {
      const phrase = item.verbatimQuote;
      const clarification = /modern|clean|polished|sleek|premium/i.test(phrase)
        ? "Could you share one or two visual references?" : prompt;
      add(slot, 2, "You mentioned “" + phrase + "” for " + SLOT_META[slot].label.toLowerCase() + ". " + clarification, choices, "clarify-" + item.id, phrase);
    }
  }
  // Only follow up on open topics. Fully specified requests get five review prompts.
  const open = slots.filter(s => s.status !== "confirmed" || s.items.some(i => i.classification === "unclear"));
  const followUps = [
    "Who can make the final decision on",
    "When can you confirm",
    "What limits should we observe for",
    "What would you like us to leave out of",
  ];
  for (const [index, lead] of followUps.entries()) {
    for (const { slot } of open) {
      if (questions.length >= 5) break;
      add(slot, 3, lead + " " + SLOT_META[slot].label.toLowerCase() + "?", [], "follow-up-" + index);
    }
  }
  for (const { slot, items } of slots) {
    if (questions.length >= 5) break;
    const fact = items.find(i => i.classification === "confirmed");
    if (fact) add(slot, 3, "Can we use “" + fact.verbatimQuote + "” for " +
      SLOT_META[slot].label.toLowerCase() + "?", [], "review");
  }
  questions.sort((a, b) => a.priority - b.priority);
  // Preserve one question for every unresolved slot before filling spare places.
  const first = new Set(open.map(s => questions.find(q => q.slot === s.slot)));
  const selected = [...questions.filter(q => first.has(q)), ...questions.filter(q => !first.has(q))];
  return selected.slice(0, 8).sort((a, b) => a.priority - b.priority);
}

export function checklistFacts(verified: GuardedResult["verified"]) {
  const tasks = verified.filter(i => i.classification === "confirmed" &&
    (i.slot === "deliverables" || i.slot === "core_features"));
  // Suppress fragments already covered by a longer citation.
  return tasks.filter((item, index) => !tasks.some((other, j) =>
    j !== index && other.offset.start <= item.offset.start && other.offset.end >= item.offset.end &&
    (j < index || other.offset.start < item.offset.start || other.offset.end > item.offset.end)
  ));
}

type RunInfo = Pick<AnalysisResult, "requestId" | "analyzedAt" | "fallbackReason"> & { latencyMs: number };

export function buildAuditResult(
  input: NormalizedInput, guarded: GuardedResult, _suggestions: LlmSuggestedQuestion[],
  engineMode: AnalysisResult["engineMode"], run: RunInfo,
): AnalysisResult {
  const { verified, quarantined } = guarded;
  const slots = SEVEN_SLOTS.map((slot): SlotAudit => {
    const items = verified.filter(i => i.slot === slot &&
      (i.classification === "confirmed" || i.classification === "unclear"));
    const status = items.some(i => i.classification === "confirmed") ? "confirmed"
      : items.length ? "unclear" : "missing";
    return { slot, label: SLOT_META[slot].label, items, status,
      missingReason: status === "missing" ? "No verified requirement found." : undefined };
  });
  const confirmedSlotCount = slots.filter(s => s.status === "confirmed").length;
  const readiness = confirmedSlotCount < 4
    ? ["not_ready", "Not ready for a reliable quote"]
    : confirmedSlotCount < 6
      ? ["partially_scoped", "Partially scoped — clarify open blockers first"]
      : ["mostly_clear", "Core scope mostly clear — verify details before kickoff"];
  const briefFields = slots.map(({ slot, label, items }) => {
    const facts = items.filter(i => i.classification === "confirmed").map(i => i.verbatimQuote);
    const unclear = items.filter(i => i.classification === "unclear").map(i => i.verbatimQuote);
    return { slot, label, value: facts.join("\n") || "To be confirmed",
      isToBeConfirmed: !facts.length, manuallyEdited: false,
      unclearNote: unclear.length ? "Clarify “" + unclear.join("”, “") + "”" : undefined };
  });
  const deliverablesChecklist = checklistFacts(verified).map(i => ({
    id: "task-" + i.id, text: i.verbatimQuote, checked: false, linkedItemId: i.id, manuallyAdded: false,
  }));
  return AnalysisResultSchema.parse({
    requestId: run.requestId, analyzedAt: run.analyzedAt, rawText: input.rawText,
    engineMode, fallbackReason: engineMode === "fallback" ? run.fallbackReason ?? "Local rule scanner" : undefined,
    projectTitle: "Untitled Project Request — To be confirmed",
    confirmedSlotCount, readinessVerdict: readiness[0], readinessMessage: readiness[1],
    slots, exclusions: verified.filter(i => i.classification === "excluded"), quarantined,
    briefFields, deliverablesChecklist, questions: questionsFor(slots),
    meta: { charCount: input.charCount, vagueTermsDetected: vagueMatches(input.rawText).length,
      hasWhatsAppFormatting: input.hasWhatsAppTimestamps, latencyMs: run.latencyMs },
  });
}
