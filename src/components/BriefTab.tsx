import { useRef } from "react";
import { Ban, CheckCircle2, CircleDashed, Copy, ListChecks, PencilLine, Plus, Trash2 } from "lucide-react";
import { formatMarkdownBrief, formatPlainTextBrief } from "@/lib/exportFormatter";
import type { DeliverableChecklistItem } from "@/types/brief";
import Editor, { type EditorProps } from "./Editor";

export default function BriefTab({ result, change, copy, draft, setDraft }: EditorProps & {
  draft: string; setDraft: (text: string) => void;
}) {
  const checklist = useRef<HTMLElement>(null);
  const { briefFields, deliverablesChecklist: tasks } = result;
  function updateTask(id: string, patch: Partial<DeliverableChecklistItem> & { manuallyEdited?: boolean }) {
    change({ ...result, deliverablesChecklist: tasks.map(t => t.id === id ? { ...t, ...patch } : t) });
  }
  return <div className="editorSheet">
    <div className="copyBar">
      <button className="primary" onClick={() => copy(formatMarkdownBrief(result))}><Copy size={15}/>Copy Markdown Brief</button>
      <button className="quiet" onClick={() => copy(formatPlainTextBrief(result))}><Copy size={15}/>Copy Plain Text Brief</button>
    </div>
    <h2>Editable Brief</h2>
    <label className="titleField">Project Title
      <Editor label="Project Title" value={result.projectTitle} placeholder="Untitled Project Request — To be confirmed"
        change={projectTitle => change({ ...result, projectTitle })}/>
    </label>
    {briefFields.map((field, index) => {
      const unresolved = field.isToBeConfirmed;
      const fromAudit = result.slots[index].items.some(i => i.manuallyEdited);
      const manual = field.manuallyEdited || fromAudit;
      return <section className="briefField" key={field.slot}>
        <h3><span>0{index + 1}</span>{field.label}
          {unresolved ? <span className="badge unclear"><CircleDashed aria-hidden="true" size={14}/>To be confirmed</span>
            : !manual && <span className="badge confirmed"><CheckCircle2 aria-hidden="true" size={14}/>Confirmed</span>}
          {field.source && <span className="edited">Client reply</span>}
          {manual && <span className="edited"><PencilLine size={13}/>Edited by you</span>}
        </h3>
        {field.needsReconfirmation && <div className="notice">
          Scope changed. This draft stays out of exports until you reconfirm it.
          <button type="button" className="quiet" disabled={!field.value.trim()} onClick={() => change({ ...result,
            briefFields: briefFields.map(f => f.slot === field.slot
              ? { ...f, needsReconfirmation: false, isToBeConfirmed: false } : f),
          })}>Reconfirm detail</button>
        </div>}
        {field.unclearNote && <p>{field.unclearNote}</p>}
        <Editor label={field.label} value={unresolved && !field.manuallyEdited ? "" : field.value}
          placeholder="Add an agreed detail…" change={value => change({ ...result,
            briefFields: briefFields.map(f => f.slot === field.slot ?
              { ...f, value, manuallyEdited: true, isToBeConfirmed: !!f.needsReconfirmation || !value.trim() } : f),
          })}/>
      </section>;
    })}
    <section className="briefField">
      <h3 className="danger"><Ban size={17}/>Out of Scope (Confirmed Exclusions)</h3>
      {result.exclusions.length ? result.exclusions.map(i => <p key={i.id}>{i.verbatimQuote}</p>) : <p>No exclusions recorded.</p>}
    </section>
    <section className="briefField" ref={checklist}>
      <h2><ListChecks size={19}/>Deliverables Checklist</h2>
      {!tasks.length && <p>No concrete deliverables confirmed yet. Resolve the missing scope questions or add agreed items manually.</p>}
      {tasks.map((task, index) => <div className="taskRow" key={task.id}>
        <input type="checkbox" checked={task.checked} aria-label={"Complete item " + (index + 1)}
          onChange={e => updateTask(task.id, { checked: e.target.checked })}/>
        <div>
          <Editor label={"Checklist item " + (index + 1)} value={task.text} change={text => updateTask(task.id, { text, manuallyEdited: true })}/>
          {task.manuallyEdited && !task.manuallyAdded && <span className="edited">Edited by you</span>}
          {task.manuallyAdded && <span className="edited"><PencilLine size={13}/>Added manually</span>}
        </div>
        <button className="danger" aria-label={"Delete item " + (index + 1)}
          onClick={() => {
            change({ ...result, deliverablesChecklist: tasks.filter(t => t.id !== task.id) });
            requestAnimationFrame(() => {
              const rows = checklist.current?.querySelectorAll<HTMLButtonElement>(".taskRow button");
              (rows?.[index] ?? rows?.[index - 1] ?? checklist.current?.querySelector<HTMLInputElement>(".addTask input"))?.focus();
            });
          }}><Trash2 size={16}/></button>
      </div>)}
      <form className="addTask" onSubmit={e => {
        e.preventDefault();
        if (!draft.trim()) return;
        change({ ...result, deliverablesChecklist: [...tasks, {
          id: crypto.randomUUID(), checked: false, text: draft.trim(), manuallyAdded: true,
        }] });
        setDraft("");
      }}>
        <input aria-label="New confirmed item" placeholder="Add confirmed item" value={draft} onChange={e => setDraft(e.target.value)}/>
        <button className="quiet" disabled={!draft.trim()}><Plus size={15}/>Add confirmed item</button>
      </form>
    </section>
  </div>;
}
