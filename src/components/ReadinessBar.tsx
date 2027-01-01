import { AlertTriangle, ShieldCheck, ShieldAlert, CheckCircle2 } from "lucide-react";
import type { AnalysisResult } from "@/types/brief";

export default function ReadinessBar({ result: r, risks, open, questions }: {
  risks: () => void; result: AnalysisResult; open: () => void; questions?: () => void;
}) {
  const ready = r.confirmedSlotCount >= 6;
  const Icon = ready ? CheckCircle2 : AlertTriangle;
  const blocked = r.quarantined.length;
  const contradictions = r.scopeRisks.filter(x => x.severity === "contradiction").length;
  const riskCount = r.scopeRisks.length;
  const openQs = r.questions.filter(q => !q.resolvedByReply).length;
  const riskLabel = contradictions > 0 && contradictions < riskCount
    ? `Review ${contradictions} conflict${contradictions === 1 ? "" : "s"}, ${riskCount - contradictions} tension${riskCount - contradictions === 1 ? "" : "s"}`
    : contradictions > 0 ? `Review ${contradictions} conflict${contradictions === 1 ? "" : "s"}`
    : `Review ${riskCount} flagged risk${riskCount === 1 ? "" : "s"}`;

  return <section aria-label="Project readiness" className="paper readiness">
    <div className="readinessTop" aria-live="polite" aria-atomic="true">
      <strong><b>{r.confirmedSlotCount} of 7</b> scoping slots confirmed</strong>
      <div className="meter" aria-hidden="true">{r.slots.map(s => <i key={s.slot} className={s.status}/>)}</div>
      <span className={ready ? "good" : "warning"}><Icon aria-hidden="true" size={16}/>{r.readinessMessage}</span>
    </div>
    <div className="readinessMeta">
      {(["confirmed", "unclear", "missing"] as const).map(status =>
        <span key={status} className={"badge " + status}>{r.slots.filter(s => s.status === status).length} {status}</span>)}
      {r.engineMode === "ai" ? <span className="badge confirmed"><ShieldCheck aria-hidden="true" size={15}/>Verified AI + EvidenceGuard</span>
        : r.fallbackReason === "LOCAL_ONLY" ? <span className="badge confirmed"><ShieldCheck aria-hidden="true" size={15}/>On-device analysis</span>
        : <span className="notice"><AlertTriangle aria-hidden="true" size={15}/>Fallback Mode / Local Rule Scanner active</span>}
    </div>
    <div className="readinessActions">
      {riskCount > 0 && <button type="button" className={"nextBtn " + (contradictions > 0 ? "dangerBtn" : "warnBtn")} onClick={risks}>
        <AlertTriangle aria-hidden="true" size={15}/>{riskLabel}</button>}
      {questions && openQs > 0 && <button type="button" className={"nextBtn " + (riskCount === 0 ? "primary" : "quiet")} onClick={questions}>
        Answer {openQs} question{openQs === 1 ? "" : "s"}</button>}
      {blocked > 0 && <button type="button" className="nextBtn ghost danger" onClick={open}>
        <ShieldAlert aria-hidden="true" size={15}/>{blocked} blocked claim{blocked === 1 ? "" : "s"}</button>}
    </div>
  </section>;
}
