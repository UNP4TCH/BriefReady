import LocalIntakeHub from "./LocalIntakeHub";
import { LocalToggle, PrivacyNotice } from "./PrivacyModal";
import type { ProjectType } from "@/types/brief";
import ProjectSelector from "./ProjectSelector";
import { useState } from "react";
import { LoaderCircle, ShieldAlert, PencilLine, ListChecks } from "lucide-react";
import type { SamplePreset } from "@/data/samplePresets";
import { detectPII, redactPII } from "@/lib/piiDetector";

export const stages = ["Scanning signals", "Extracting quotes", "Verifying evidence", "Building brief"];

export type IntakeContent = {
  samples: (Pick<SamplePreset, "id" | "label" | "badge" | "text"> & { icon: React.ReactNode })[];
  dock: { save: React.ReactNode; open: React.ReactNode; browse: React.ReactNode; formats: React.ReactNode[] };
};

type Props = IntakeContent & { localOnly: boolean; onLocal: (v: boolean) => void; project: ProjectType; choose: (p: ProjectType) => void; restored?: string;
  mask: boolean; toggleMask: (value: boolean) => void; text: string; change: (value: string) => void; analyze: () => void;
  loading: boolean; stage: number; error: string; local?: () => void; returnToReview?: () => void };

export default function InputWorkspace({ samples, dock, localOnly, onLocal, project, choose, restored, mask, toggleMask, text, change, analyze, loading, stage, error, local, returnToReview }: Props) {
  const [intakeBusy, lock] = useState(false);
  const [tooLong, warn] = useState(false);
  const [original, remember] = useState<string | null>(null);
  const [redactionError, report] = useState(false);
  const pii = detectPII(text);
  function replace(value: string) {
    remember(null);
    report(false);
    warn(false);
    change(value);
  }
  function redact() {
    const redacted = redactPII(text);
    if (redacted.length > 8000) {
      report(true);
      return;
    }
    remember(text);
    change(redacted);
  }
  const invalid = intakeBusy || text.trim().length < 5 || text.length > 8000;
  return <section aria-label="Request workspace"><form className="ts-proof intake" onSubmit={e => { e.preventDefault(); if (!invalid && !loading) analyze(); }}>
    <div className="composer">
    <h2><label htmlFor="request"><PencilLine size={17}/>Client message</label></h2>
    {returnToReview && <p className="tip">If the client answered your questions, use ReplyLoop in the Questions tab so you don’t lose your brief edits.</p>}
    {restored && restored !== text && <button type="button" className="quiet" onClick={() => replace(restored)}>Restore masked contacts</button>}
    <div className="writing">
      <textarea id="request" placeholder="Paste a WhatsApp message, email, or project request here…"
        aria-describedby="count" value={text} disabled={loading || intakeBusy} maxLength={8000}
        onKeyDown={e => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        onPaste={e => {
          const field = e.currentTarget;
          if (text.length + e.clipboardData.getData("text").replace(/\r\n/g, "\n").length - (field.selectionEnd - field.selectionStart) > 8000) {
            e.preventDefault();
            warn(true);
          }
        }}
        onChange={e => replace(e.target.value)}/>
      {tooLong && <p className="px-4" role="alert">Paste cancelled. Shorten your message to 8,000 characters or fewer.</p>}
      <div id="count" className={text.length >= 7600 ? "warning" : ""}>
        {text.length > 8000 ? "Shorten your request / " : text && invalid ? "Enter at least 5 characters / " : ""}
        {text.length.toLocaleString("en-US")} / 8,000<span className="sr-only"> characters</span>
      </div>
    </div>
    {(pii.hasEmail || pii.hasPhone) && <div className="notice" role="status">
      <ShieldAlert size={18}/>Contact details detected. {localOnly ? "Analysis stays on this device." : "Redact before sending to Google Gemini. Fallback may follow a failed request."} BriefReady doesn’t store or log client text on its servers. Drafts use this tab’s sessionStorage.
      <label><input type="checkbox" checked={mask} disabled={loading} onChange={e => toggleMask(e.target.checked)}/> Mask before sending (recommended)</label>
      <button type="button" disabled={loading} onClick={redact}>Permanently Redact</button>
    </div>}
    {redactionError && <p role="alert">Redaction would exceed 8,000 characters. Your message is unchanged. Shorten it or redact manually.</p>}
    {original !== null && <button type="button" disabled={loading} className="quiet mb-3" onClick={() => replace(original)}>Undo Redact</button>}
    <LocalIntakeHub dock={dock} change={replace} disabled={loading} lock={lock}/>
    {error && <p role="alert">{error}</p>}
    {local && <button className="quiet" type="button" disabled={invalid} onClick={local}>Run Local Fallback Analysis</button>}
    </div>
    <div className="inspector">
    <ProjectSelector value={project} change={choose} disabled={loading}/>
    <div className="actions">
      {returnToReview ? <button className="quiet" type="button" onClick={returnToReview}>Return to Review</button>
        : null}
      <LocalToggle active={localOnly} toggle={onLocal} disabled={loading}/>
      <div className="sr-only" role="status" aria-live="polite">{loading ? stages[stage] : ""}</div>
      <button className="primary ts-button" disabled={invalid || loading}>
        {loading ? <><LoaderCircle className="motion-safe:animate-spin" size={18}/>{stages[stage]}</> : <>Analyze Request <kbd aria-hidden="true">Ctrl+Enter</kbd></>}
      </button>
    </div>
    </div>
    <PrivacyNotice/>
    <div className="samples"><h2><ListChecks size={19}/>Try a sample</h2>
      {samples.map(p => <button type="button" key={p.id} disabled={loading || intakeBusy}
        aria-pressed={text === p.text} onClick={() => {
          replace(p.text);
          requestAnimationFrame(() => {
            const field = document.getElementById("request") as HTMLTextAreaElement;
            field.focus({ preventScroll: true });
            field.setSelectionRange(0, 0);
            field.scrollTop = 0;
            field.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
          });
        }}>
        {p.icon}<span data-kind={p.id}>{p.badge}</span>
        <strong>{p.label}</strong>
      </button>)}
    </div>
  </form></section>;
}
