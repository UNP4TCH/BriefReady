import ReplyLoopPanel from "./ReplyLoopPanel";
import { Copy, Mail, MessageCircle, PencilLine } from "lucide-react";
import { formatEmailQuestions, formatSingleQuestion, formatWhatsAppQuestions } from "@/lib/exportFormatter";
import type { ClientQuestion } from "@/types/brief";
import Editor, { type EditorProps } from "./Editor";

export default function QuestionsTab({ result, change, copy, contacts, localOnly }: EditorProps & { contacts: import("@/lib/piiDetector").MaskSession; localOnly: boolean }) {
  const questions = result.questions.filter(q => !q.resolvedByReply);
  const history = result.questions.filter(q => q.resolvedByReply);
  const title = result.projectTitle.trim() || "your project";
  const count = questions.filter(q => q.included && q.question.trim()).length;
  function update(id: string, patch: Partial<ClientQuestion>) {
    change({ ...result, questions: result.questions.map(q => q.id === id ? { ...q, ...patch } : q) });
  }

  return <div className="editorSheet">
    <h2>Client Questions</h2>
    <ReplyLoopPanel contacts={contacts} result={result} change={change} localOnly={localOnly}/>
    <div className="copyBar">
      <button className="primary" disabled={!count} onClick={() => copy(formatWhatsAppQuestions(questions, title))}>
        <MessageCircle size={16}/>Copy for WhatsApp</button>
      <button className="quiet" disabled={!count} onClick={() => copy(formatEmailQuestions(questions, title))}>
        <Mail size={16}/>Copy for Email</button>
    </div>
    <p aria-live="polite">{count ? count + " of " + questions.length + " included" : "Include at least one non-empty question to copy a message."}</p>
    <p>Options are prompts for your client to choose from. No choice is agreed in advance.</p>
    {questions.map((q, i) => <section className="slot question" key={q.id}>
      <div className="questionHead">
        <label><input type="checkbox" checked={q.included} aria-label={"Include question " + (i + 1)}
          onChange={e => update(q.id, { included: e.target.checked })}/> Include</label>
        <span className={"priority p" + q.priority}>P{q.priority} / {q.priorityLabel}</span>
        <button className="quiet" aria-label={"Copy question " + (i + 1)} disabled={!q.question.trim()} onClick={() => copy(formatSingleQuestion(q))}><Copy size={14}/>Copy</button>
      </div>
      <Editor label={"Question " + (i + 1)} value={q.question} change={question => update(q.id, { question, manuallyEdited: true })}/>
      {q.manuallyEdited && <span className="edited"><PencilLine size={13}/>Edited by you</span>}
      {q.options.length > 0 && <ol>{q.options.map((option, index) =>
        <li key={index}>{String.fromCharCode(97 + index)}) {option}</li>)}</ol>}
    </section>)}
    {!!history.length && <details className="history"><summary>Resolved by reply ({history.length})</summary>
      <ol>{history.map(q => <li key={q.id}>{q.question}</li>)}</ol></details>}
  </div>;
}
