import { PencilLine, FileText } from "lucide-react";
import type { AnalysisResult } from "@/types/brief";
import { sliceHighlights } from "@/lib/workbench";

export default function VerbatimPane({ result, active, edit, select }: {
  result: AnalysisResult; active: string; edit: () => void; select: (id: string) => void;
}) {
  const pieces = sliceHighlights(result.rawText, [...result.slots.flatMap(s => s.items), ...result.exclusions]);
  return <section className="paper source" aria-label="Original request">
    <div className="sourceTitle"><h2><FileText size={18}/>Original Message</h2>
      <button className="quiet" onClick={edit}><PencilLine size={14}/>Edit Original</button></div>
    <div className="verbatim" tabIndex={0} role="region" aria-label="Original text with linked findings">{pieces.map(({ text, start, item }) => item
      ? <mark key={start} role="button" tabIndex={0} data-source={item.id} aria-pressed={active === item.id}
          aria-label={text + " — " + item.classification + ", show in audit"}
          className={item.classification} onClick={() => select(item.id)}
          onKeyDown={e => { if (["Enter", " "].includes(e.key)) { e.preventDefault(); select(item.id); } }}>
          {text}</mark> : text)}</div>
  </section>;
}
