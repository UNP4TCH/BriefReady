import { useEffect, useRef, useState } from "react";
import { samplePresets } from "@/data/samplePresets";
import { maskPII, type MaskSession } from "@/lib/piiDetector";
import { reconcileClientReply, resolveReplyConflict, undoReconciliation } from "@/lib/replyLoop";
import { requestAnalysis } from "./requestAnalysis";
import type { EditorProps } from "./Editor";

export default function ReplyLoopPanel({ result, change, contacts, localOnly }: Omit<EditorProps,"copy"> & { contacts: MaskSession; localOnly: boolean }) {
  const [text, set] = useState("");
  const [busy, loading] = useState(false);
  const [error, report] = useState("");
  const [mask, toggle] = useState(true);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => { pending.current?.abort(); }, [localOnly]);
  const latest = useRef(result);
  useEffect(() => { latest.current = result; }, [result]);
  const summary = result.reconciliation?.summary;
  const sample = samplePresets.find(p => result.rawText.startsWith(p.text)) ?? samplePresets[0];
  const pii = maskPII(text, contacts.tokens, result.rawText);
  async function submit() {
    const controller = new AbortController();
    pending.current = controller;
    loading(true); report("");
    try {
      const reply = await requestAnalysis(mask ? pii.masked : text, result.meta.resolvedProjectType, localOnly, controller.signal);
      if (controller.signal.aborted) return;
      change(reconcileClientReply(latest.current, reply));
      if (mask) contacts.remember(pii.map);
      set("");
    } catch (err) {
      if (!controller.signal.aborted) report(err instanceof Error ? err.message : "Please retry.");
    } finally { loading(false); }
  }
  const label = (slot: string) => result.slots.find(s => s.slot === slot)?.label;
  return <details className="slot reply" open={summary ? true : undefined}>
    <summary>Client Replied? Reconcile Answers (ReplyLoop)</summary>
    {summary && <div aria-live="polite">
      <div className="replySummaryHead">
        <h3>Reconciliation summary</h3>
        <button type="button" className="quiet" disabled={busy} onClick={() => change(undoReconciliation(result))}>Undo Reconciliation</button>
      </div>
      {summary.resolvedSlots.map(s => <span className="badge confirmed" key={s}>✓ Resolved / {label(s)}</span>)}
      {summary.newExclusions.map((q,i) => <p key={i}>New exclusion / {q}</p>)}
      <p>Still open / {summary.stillOpenSlots.map(label).join(", ") || "None"}</p>
      {summary.conflicts.map(c => <section key={c.candidate.id} className="conflict">
        <strong>Conflict / {label(c.manualSlot ?? c.candidate.slot)}</strong>
        <p>Original / {c.originalQuote}</p><p>Reply / {c.replyQuote}</p>
        <div className="replyActions">
          {[false,true].map(accept => <button type="button" className="quiet" key={String(accept)}
            onClick={() => change(resolveReplyConflict(result,c.candidate.id,accept))}>
            {accept ? "Accept Client Reply" : "Keep Original"}</button>)}
        </div>
      </section>)}
    </div>}
    {!summary?.conflicts.length && <>
      <label>Client reply<textarea value={text} disabled={busy} onChange={e => set(e.target.value)}/></label>
      <p>{text.length} / 8,000 characters / {localOnly ? "On device" : "AI extraction via Google Gemini"}</p>
      {pii.masked !== text && <label className="notice"><input type="checkbox" checked={mask}
        onChange={e => toggle(e.target.checked)}/>Contact details detected / Mask before sending</label>}
      {(text.length > 8000 || (mask && pii.masked.length > 8000)) && <p role="alert">Shorten your reply to 8,000 characters.</p>}
      <div className="replyActions">
        <button type="button" className="quiet" disabled={busy} onClick={() => set(sample.sampleReply)}>Load Sample Client Reply</button>
        <button type="button" className="primary" onClick={submit} disabled={busy || text.trim().length < 5 || text.length > 8000 || (mask && pii.masked.length > 8000)}>
          {busy ? "Reconciling…" : "Reconcile Answers"}</button>
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
