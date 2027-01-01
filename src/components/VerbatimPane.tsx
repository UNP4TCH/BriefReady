import { useState } from "react";
import { whatsappPrefix } from "@/lib/inputNormalizer";
import { PencilLine, FileText } from "lucide-react";
import type { AnalysisResult, VerifiedItem } from "@/types/brief";
import { sliceHighlights } from "@/lib/workbench";

export default function VerbatimPane({ result, active, edit, select, onRisk }: {
  result: AnalysisResult; active: string; edit: () => void; select: (id: string) => void; onRisk?: () => void;
}) {
  const [clean, showClean] = useState(result.meta.hasWhatsAppFormatting);
  const existing = [...result.slots.flatMap(s => s.items), ...result.exclusions];
  const conflictSpans = result.scopeRisks
    .filter(r => r.severity === "contradiction")
    .flatMap(r => r.quotes);
  const syntheticConflicts: VerifiedItem[] = conflictSpans
    .filter((q, idx, arr) =>
      arr.findIndex(o => o.start === q.start && o.end === q.end) === idx &&
      !existing.some(item => item.offset.start < q.end && q.start < item.offset.end))
    .map(q => ({
      id: `conflict-src-${q.start}`,
      slot: "core_features",
      claim: q.quote,
      verbatimQuote: q.quote,
      offset: { start: q.start, end: q.end },
      originalClassification: "unclear",
      classification: "unclear",
      source: "fallback",
      downgradedByGuard: false,
      manuallyEdited: false,
    }));
  const isConflictQuote = (item: VerifiedItem) =>
    conflictSpans.some(q => q.start < item.offset.end && item.offset.start < q.end);
  const pieces = sliceHighlights(result.rawText, [...existing, ...syntheticConflicts]);
  return <section className="paper source" aria-label="Original request">
    <div className="sourceTitle"><h2><FileText size={16}/>Original Message</h2>
      {result.meta.hasWhatsAppFormatting && <div className="filters">
        {["Raw Text","Clean Chat"].map((name,i) => <button key={name} aria-pressed={clean === !!i} onClick={() => showClean(!!i)}>{name}</button>)}
      </div>}
      <button className="ghost" onClick={edit}><PencilLine size={14}/>Edit</button></div>
    <div className="verbatim" tabIndex={0} role="region" aria-label="Original text with linked findings">{pieces.map(({ text, start, item }) => {
      if (!item) {
        return clean ? text.split(new RegExp("(" + whatsappPrefix.source + ")", "gim")).map((part,i) => i % 2
          ? <span className="chatMeta" key={i}>{part}</span> : part) : text;
      }
      const isSynthetic = item.id.startsWith("conflict-src-");
      const inConflict = isSynthetic || isConflictQuote(item);
      const cls = isSynthetic ? "conflictMark" : item.classification + (inConflict ? " inConflict" : "");
      const indexLabel = isSynthetic ? "!" : item.classification === "excluded" ? "×"
        : String(result.slots.findIndex(s => s.items.includes(item)) + 1).padStart(2, "0");
      const activate = () => (isSynthetic && onRisk ? onRisk() : select(item.id));
      return <mark key={start} role="button" tabIndex={0} data-source={item.id} aria-pressed={active === item.id}
        aria-label={isSynthetic ? `${text} — conflicting requirement in ScopeSense, show in audit`
          : `${text} — ${item.classification}${inConflict ? ", part of contradiction" : ""}, show in audit`}
        className={cls} onClick={activate}
        onKeyDown={e => { if (["Enter", " "].includes(e.key)) { e.preventDefault(); activate(); } }}>
        {text}<sup aria-hidden="true" data-index={indexLabel}/></mark>;
    })}</div>
  </section>;
}
