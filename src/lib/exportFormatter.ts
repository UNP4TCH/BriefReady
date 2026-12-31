import type { DraftResult } from "./workbench";
import type { ClientQuestion } from "@/types/brief";

type Draft = Pick<DraftResult, "projectTitle" | "briefFields" | "exclusions" | "deliverablesChecklist">;

function brief(state: Draft, markdown: boolean) {
  const section = (name: string, body: string) => (markdown ? "## " : "") + name + "\n" + body;
  const tasks = state.deliverablesChecklist.filter(t => t.text.trim()).map(t => "- [" + (t.checked ? "x" : " ") + "] " + t.text);
  const exclusions = state.exclusions.map(i => "- " + i.claim);
  return [
    (markdown ? "# " : "") + (state.projectTitle.trim() || "Untitled Project Request — To be confirmed"),
    ...state.briefFields.map(f => section(f.label, !f.needsReconfirmation && !f.isToBeConfirmed && f.value.trim() ? f.value : "To be confirmed")),
    section("Out of Scope (Confirmed Exclusions)", exclusions.join("\n") || "None recorded"),
    section("Deliverables Checklist", tasks.join("\n") || "No concrete deliverables confirmed yet."),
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
