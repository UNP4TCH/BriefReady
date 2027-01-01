import { negationSpans } from "@/lib/localScanner";
import { evidenceSegment } from "@/lib/workbench";
import { AlertTriangle, Ban, CheckCircle2, CircleDashed, PencilLine, ShieldAlert, Quote } from "lucide-react";
import type { AnalysisResult, SlotAudit, VerifiedItem } from "@/types/brief";
import { isNegatedQuote, resolveQuoteOffset, isRelevant } from "@/lib/evidenceGuard";

const badges = {
  confirmed: [CheckCircle2, "Confirmed"], unclear: [AlertTriangle, "Unclear"],
  missing: [CircleDashed, "Missing"], excluded: [Ban, "Excluded"],
} as const;

function Badge({ status }: { status: VerifiedItem["classification"] }) {
  const [Icon, label] = badges[status];
  return <span className={"badge " + status}><Icon aria-hidden="true" size={14}/>{label}</span>;
}

type Props = {
  result: AnalysisResult; active: string; filter: string; setFilter: (s: string) => void;
  select: (id: string) => void; update: (id: string, status: SlotAudit["status"], quote?: string) => void;
  cite: (q: {start: number; end: number; quote: string}) => void;
  expanded: boolean; toggle: (open: boolean) => void;
};

export default function AuditTab({ result, cite, active, filter, setFilter, select, update, expanded, toggle }: Props) {
  const excludedSpans = negationSpans(result.rawText);
  const filters = ["All", "Confirmed", "Unclear", "Missing", "Exclusions"];
  if (result.quarantined.length) filters.push("Quarantined");
  const all = filter === "All";
  function finding(item: VerifiedItem) {
    const status = item.classification;
    const { start, end } = item.offset;
    const provenance = start >= (result.meta.replyStarts?.[0] ?? Infinity) ? "Client Reply"
      : item.source === "manual" ? "Manual" : item.source === "ai" ? "Verified AI"
      : result.engineMode === "ai" ? "Local Backfill" : "Local Fallback";
    return <div key={item.id} className={"finding" + (active === item.id ? " selected" : "")}>
      <button className="quote" data-audit={item.id} onClick={() => select(item.id)}>
        <Quote size={15}/>{item.verbatimQuote}
      </button>
      <details className="proof">
        <summary>Evidence</summary>
        <blockquote>{item.verbatimQuote}</blockquote>
        {status === "excluded" && excludedSpans.filter(o => o.start !== start &&
          o.phrase.toLowerCase() === item.verbatimQuote.toLowerCase()).map(o =>
          <p key={o.start}>Repeated citation / Chars {o.start}&ndash;{o.end}</p>)}
        <p>Chars {start}&ndash;{end} / <span className="edited">{provenance}</span></p>
        <ul>
          <li>Verbatim offset match / {result.rawText.slice(start,end) === item.verbatimQuote ? "✓ Passed" : "Review"}</li>
          <li>Negation window / {status === "excluded" ? "Exclusion" : isNegatedQuote(evidenceSegment(result, item.offset.start),item.verbatimQuote) ? "Conflict" : "✓ Passed"}</li>
          <li>Slot relevance / {isRelevant(item.slot,item.verbatimQuote,result.meta.resolvedProjectType) ? "✓ Passed" : "Check context"}</li>
          <li>Vague or historical wording / {item.guardNote ? (item.manuallyEdited ? "Original guard assessment (overridden) / " : "Downgraded / ") + item.guardNote : item.ambiguityReason ?? "✓ Passed"}</li>
        </ul>
        {item.manuallyEdited && <p>Originally {item.originalClassification} → Edited by you to {status}</p>}
      </details>
      {status === "unclear" && <p>{item.ambiguityReason || "Clarify this detail with the client."}</p>}
      {item.downgradedByGuard && !item.manuallyEdited && <small>Downgraded by EvidenceGuard</small>}
      <div className="flex flex-wrap gap-2 items-center">
        {status === "excluded" ? <Badge status={status}/> : <label className={"badge control " + status}>
          {status === "confirmed" ? <CheckCircle2 aria-hidden="true" size={14}/> : status === "missing" ? <CircleDashed aria-hidden="true" size={14}/> : <AlertTriangle aria-hidden="true" size={14}/>}
          <select aria-label={"Change classification for " + item.verbatimQuote}
          value={status} onChange={e => update(item.id, e.target.value as SlotAudit["status"])}>
          <option value="confirmed">Confirmed</option><option value="unclear">Unclear</option><option value="missing">Missing</option>
        </select></label>}
        {item.manuallyEdited && <span className="edited"><PencilLine size={13}/>Edited by you</span>}
      </div>
    </div>;
  }
  return <>
    <h2 className="sr-only">Audit Breakdown</h2>
    <div className="filters">{filters.map(f => <button key={f} aria-pressed={filter === f}
      onClick={() => { setFilter(f); if (f === "Quarantined") toggle(true); }}>{f}</button>)}</div>
    {all && !!result.scopeRisks.length && <section id="risks" tabIndex={-1} className="slot">
      <h3>ScopeSense</h3>
      {result.scopeRisks.map((risk,index) => {
        const isConflict = risk.severity === "contradiction";
        const [headline, ...rest] = isConflict ? risk.message.split(". ") : [risk.message];
        const consequence = rest.join(". ");
        return <div className={isConflict ? "conflict" : "tension"} key={index}>
          <strong>{isConflict ? (consequence ? headline + "." : "Hard contradiction") : "Scope tension"}</strong>
          {isConflict ? (consequence ? <p>{consequence}</p> : <p>{risk.message}</p>) : <p>{risk.message}</p>}
          {risk.quotes.map((q,i) => <button className="quote" key={i} onClick={() => cite(q)}><Quote size={14}/>{q.quote}</button>)}
        </div>;
      })}
    </section>}
    {result.slots.map((s, i) => {
      const items = s.items.filter(item => all || item.classification === filter.toLowerCase());
      if (!all && !items.length && s.status !== filter.toLowerCase()) return null;
      return <details open key={s.slot} className="slot">
        <summary><h3><span className="index">0{i + 1}</span>{s.label}<Badge status={s.status}/></h3></summary>
        {items.map(finding)}
        {s.status === "missing" && <p><span className="badge unclear"><CircleDashed aria-hidden="true" size={14}/>To be confirmed</span></p>}
      </details>;
    })}
    {(all || filter === "Exclusions") && <section className="slot">
      <h3><Ban size={17}/>Requirement Exclusions</h3>
      {result.exclusions.length ? result.exclusions.map(finding) : <p>No explicit exclusions found.</p>}
    </section>}
    {result.quarantined.length > 0 && (all || filter === "Quarantined") && <section className="slot">
      <button id="drawer" className="badge excluded" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
        <ShieldAlert aria-hidden="true" size={18}/>Quarantined Claims ({result.quarantined.length}) {expanded ? "−" : "+"}
      </button>
      {expanded && result.quarantined.map(q => {
        const locked = q.reason === "NEGATION_CONFLICT" || isNegatedQuote(result.rawText, q.verbatimQuote);
        const found = resolveQuoteOffset(result.rawText, q.verbatimQuote);
        return <form key={q.id} className="finding" onSubmit={e => {
          e.preventDefault();
          const input = e.currentTarget.elements.namedItem("quote") as HTMLInputElement | null;
          if (locked) return;
          if (input && isNegatedQuote(result.rawText, input.value)) {
            input.setCustomValidity("This passage is negated. Choose a positive requirement.");
            input.reportValidity();
            return;
          }
          if (input && !resolveQuoteOffset(result.rawText, input.value)) {
            input.setCustomValidity("Copy an exact passage from the original message.");
            input.reportValidity();
            return;
          }
          update(q.id, "unclear", input?.value);
        }}>
          <strong>{q.claim}</strong><p>{q.explanation} ({q.reason})</p>
          {!found && <label>Matching quote from the original
            <input aria-label="Matching quote from the original" required maxLength={400} name="quote" onChange={e => e.target.setCustomValidity("")}/></label>}
          {locked ? <small>Negation conflict. Edit the original and reanalyze after clarification.</small>
            : <><button className="quiet">Promote to Audit</button><small>Opens as unclear for review.</small></>}
        </form>;
      })}
    </section>}
    {!all && ["Confirmed", "Unclear", "Missing"].includes(filter) && !result.slots.some(s =>
      s.status === filter.toLowerCase() || s.items.some(i => i.classification === filter.toLowerCase())) &&
      <p className="p-6">No matching items.</p>}
  </>;
}
