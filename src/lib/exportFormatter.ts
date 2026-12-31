import type { DraftResult } from "./workbench";
import type { ClientQuestion } from "@/types/brief";

type Draft = Pick<DraftResult, "slots" | "projectTitle" | "briefFields" | "exclusions" | "deliverablesChecklist">;

function brief(state: Draft, markdown: boolean) {
  const section = (name: string, body: string) => (markdown ? "## " : "") + name + "\n" + body;
  const overrides = state.slots.flatMap(s => s.items.filter(i => i.manuallyEdited && i.classification === "confirmed"));
  const edited = " [Manually edited]";
  const confirmed = " [Manually confirmed — verify with client]";
  const tasks = state.deliverablesChecklist.filter(t => t.text.trim()).map(t => {
    const tag = t.manuallyAdded ? " [Added manually]" : t.manuallyEdited ? edited :
      overrides.some(i => i.id === t.linkedItemId) ? confirmed : "";
    return "- [" + (t.checked ? "x" : " ") + "] " + t.text + tag;
  });
  const manual = overrides.length || state.briefFields.some(f => f.manuallyEdited) ||
    state.deliverablesChecklist.some(t => t.manuallyAdded || t.manuallyEdited);
  const exclusions = state.exclusions.map(i => "- " + i.claim);
  return [
    (markdown ? "# " : "") + (state.projectTitle.trim() || "Untitled Project Request — To be confirmed"),
    ...state.briefFields.map(f => {
      if (f.needsReconfirmation || f.isToBeConfirmed || !f.value.trim()) return section(f.label, "To be confirmed");
      if (f.manuallyEdited) return section(f.label, f.value + edited);
      const items = state.slots.find(s => s.slot === f.slot)?.items.filter(i => i.classification === "confirmed") ?? [];
      const value = items.some(i => i.manuallyEdited)
        ? items.map(i => i.verbatimQuote + (i.manuallyEdited ? confirmed : "")).join("\n") : f.value;
      return section(f.label, value);
    }),
    section("Out of Scope (Confirmed Exclusions)", exclusions.join("\n") || "None recorded"),
    section("Deliverables Checklist", tasks.join("\n") || "No concrete deliverables confirmed yet."),
    ...(manual ? ["Provenance: Tagged entries reflect freelancer decisions. Verify them with the client."] : []),
  ].join("\n\n");
}

export const formatMarkdownBrief = (state: Draft) => brief(state, true);
export const formatPlainTextBrief = (state: Draft) => brief(state, false);

export function formatSingleQuestion(q: ClientQuestion) {
  return [q.question, ...q.options.map((o, i) => "  " + String.fromCharCode(97 + i) + ") " + o)].join("\n");
}

function message(questions: ClientQuestion[], title: string, email: boolean) {
  const selected = questions.filter(q => q.included && q.question.trim());
  if (!selected.length) return "";
  const intro = email ? "Subject: Scope questions — " + title + "\n\nHello,\n\nCould you clarify the following points?"
    : "Hi! A few questions about " + title + " before I quote.";
  return [intro, ...selected.map((q, i) => (email ? (i + 1) + ". " : "• ") + formatSingleQuestion(q)),
    email ? "Thank you for your time." : "Thanks!"].join("\n\n");
}

export const formatWhatsAppQuestions = (questions: ClientQuestion[], projectTitle: string) =>
  message(questions, projectTitle, false);
export const formatEmailQuestions = (questions: ClientQuestion[], projectTitle: string) =>
  message(questions, projectTitle, true);
