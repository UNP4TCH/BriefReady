import { useState } from "react";
import { whatsappPrefix } from "@/lib/inputNormalizer";
import { PencilLine, FileText } from "lucide-react";
import type { AnalysisResult } from "@/types/brief";
import { sliceHighlights } from "@/lib/workbench";

export default function VerbatimPane({ result, active, edit, select }: {
  result: AnalysisResult; active: string; edit: () => void; select: (id: string) => void;
}) {
  const [clean, showClean] = useState(false);
  const pieces = sliceHighlights(result.rawText, [...result.slots.flatMap(s => s.items), ...result.exclusions]);
  return <section className="paper source" aria-label="Original request">
    <div className="sourceTitle"><h2><FileText size={18}/>Original Message</h2>
      {result.meta.hasWhatsAppFormatting && <div className="filters">
        {["Raw Text","Clean Chat"].map((name,i) => <button key={name} aria-pressed={clean === !!i} onClick={() => showClean(!!i)}>{name}</button>)}
      </div>}
      <button className="quiet" onClick={edit}><PencilLine size={14}/>Edit Original</button></div>
    <div className="verbatim" tabIndex={0} role="region" aria-label="Original text with linked findings">{pieces.map(({ text, start, item }) => item
      ? <mark key={start} role="button" tabIndex={0} data-source={item.id} aria-pressed={active === item.id}
          aria-label={text + " — " + item.classification + ", show in audit"}
          className={item.classification} onClick={() => select(item.id)}
          onKeyDown={e => { if (["Enter", " "].includes(e.key)) { e.preventDefault(); select(item.id); } }}>
          {text}<sup aria-hidden="true" data-index={item.classification === "excluded" ? "×" :
            String(result.slots.findIndex(s => s.items.includes(item)) + 1).padStart(2, "0")}/></mark> : clean ?
        text.split(new RegExp("(" + whatsappPrefix.source + ")", "gim")).map((part,i) => i % 2
          ? <span className="chatMeta" key={i}>{part}</span> : part) : text)}</div>
  </section>;
}
