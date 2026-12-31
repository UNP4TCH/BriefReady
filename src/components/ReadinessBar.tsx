import { AlertTriangle, ShieldCheck, ShieldAlert, CheckCircle2 } from "lucide-react";
import type { AnalysisResult } from "@/types/brief";

export default function ReadinessBar({ result: r, risks, open }: { risks: () => void; result: AnalysisResult; open: () => void }) {
  const ready = r.confirmedSlotCount >= 6;
  const Icon = ready ? CheckCircle2 : AlertTriangle;
  const count = r.quarantined.length;
  return <section aria-label="Project readiness" aria-live="polite" aria-atomic="true" className="paper readiness">
    <div><strong><b>{r.confirmedSlotCount} of 7</b> scoping slots confirmed</strong>
      <div className="meter" aria-hidden="true">{r.slots.map(s => <i key={s.slot} className={s.status}/>)}</div>
      <span className={ready ? "good" : "warning"}><Icon aria-hidden="true" size={16}/>{r.readinessMessage}</span></div>
    {(["confirmed", "unclear", "missing"] as const).map(status =>
      <span key={status} className={"badge " + status}>{r.slots.filter(s => s.status === status).length} {status}</span>)}
    {r.engineMode === "ai" ? <span className="badge confirmed"><ShieldCheck aria-hidden="true" size={16}/>Verified AI + EvidenceGuard</span>
      : r.fallbackReason === "LOCAL_ONLY" ? <span className="badge confirmed"><ShieldCheck aria-hidden="true" size={16}/>Analyzed on device</span>
      : <span className="notice"><AlertTriangle aria-hidden="true" size={17}/>Fallback Mode / Local Rule Scanner is active because AI extraction was unavailable.</span>}
    {r.scopeRisks.length > 0 && <button className="badge unclear" onClick={risks}>
      <AlertTriangle aria-hidden="true" size={16}/>ScopeSense / {r.scopeRisks.length} flagged</button>}
    {count > 0 && <button className="badge excluded" onClick={open}><ShieldAlert aria-hidden="true" size={16}/>
      {count} unverified claim{count === 1 ? "" : "s"} blocked by EvidenceGuard</button>}
  </section>;
}
