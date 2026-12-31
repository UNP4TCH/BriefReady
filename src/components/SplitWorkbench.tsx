import { useState } from "react";
import ProjectSelector from "./ProjectSelector";
import { changeProfile, type DraftResult } from "@/lib/workbench";
import type { SlotAudit } from "@/types/brief";
import { overrideItem } from "@/lib/workbench";
import ReadinessBar from "./ReadinessBar";
import VerbatimPane from "./VerbatimPane";
import AuditTab from "./AuditTab";
import BriefTab from "./BriefTab";
import QuestionsTab from "./QuestionsTab";

const tabs = ["audit", "brief", "questions"] as const;
const titles = ["Audit Breakdown", "Editable Brief & Checklist", "Client Questions"];
export type Tab = typeof tabs[number];

type Props = {
  contacts: import("@/lib/piiDetector").MaskSession;
  copy: (text: string) => void; draft: string; setDraft: (value: string) => void;
  localOnly: boolean; result: DraftResult; change: (r: DraftResult) => void; edit: () => void;
  active: string; highlight: (id: string) => void; tab: Tab; setTab: (tab: Tab) => void;
};

export default function SplitWorkbench({ contacts, localOnly, result, change, edit, active, highlight, tab, setTab, copy, draft, setDraft }: Props) {
  const [original, setOriginal] = useState(false);
  const [filter, setFilter] = useState("All");
  const [expanded, toggle] = useState(false);

  function jump(id: string, source: boolean, citation?: {start: number; end: number; quote: string}) {
    highlight(id);
    setOriginal(source);
    if (!source) { setTab("audit"); setFilter("All"); }
    requestAnimationFrame(() => {
      const item = citation ? { offset: citation, verbatimQuote: citation.quote } : result.slots.flatMap(s => s.items).concat(result.exclusions).find(i => i.id === id);
      const escaped = CSS.escape(id);
      const target = document.querySelector<HTMLElement>(source ? '[data-source="' + escaped + '"]' : '[data-audit="' + escaped + '"]');
      if (!target && source && item) {
        // A missing or fully overlapped quote has no independent colored mark.
        const node = document.querySelector<HTMLElement>(".verbatim");
        const { start, end } = item.offset;
        if (!node || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 ||
            end <= start || end > result.rawText.length || node.textContent !== result.rawText) return;
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        const range = new Range();
        let pos = 0;
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const end = pos + (n.textContent?.length ?? 0);
          if (pos <= item.offset.start && item.offset.start < end) range.setStart(n, item.offset.start - pos);
          if (item.offset.end <= end) { range.setEnd(n, item.offset.end - pos); break; }
          pos = end;
        }
        if (range.collapsed || range.toString() !== item.verbatimQuote) return;
        node.focus({ preventScroll: true });
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(range);
        node.scrollTop += range.getBoundingClientRect().top - node.getBoundingClientRect().top - 40;
        node.scrollIntoView({ block: "center" });
        return;
      }
      const row = target?.closest<HTMLDetailsElement>("details.slot");
      if (row) row.open = true;
      target?.focus({ preventScroll: true });
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      target?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "center" });
      if (!reduced) target?.animate([{ boxShadow: "0 0 0 4px var(--confirmed)" }, { boxShadow: "0 0 0 0 transparent" }], 1500);
    });
  }

  function update(id: string, status: SlotAudit["status"], quote?: string) {
    const next = overrideItem(result, id, status, quote);
    change(next);
    setFilter("All");
    if (result.quarantined.some(q => q.id === id)) jump("review-" + id, false);
  }

  return <>
    <ProjectSelector value={result.meta.selectedProjectType} resolved={result.meta.resolvedProjectType}
      change={choice => change(changeProfile(result, choice))}/>
    <ReadinessBar result={result} risks={() => {
      setOriginal(false); setTab("audit"); setFilter("All");
      requestAnimationFrame(() => document.getElementById("risks")?.focus());
    }} open={() => {
      setOriginal(false); setTab("audit"); setFilter("All"); toggle(true);
      requestAnimationFrame(() => document.getElementById("drawer")?.focus());
    }}/>
    <div className="switcher">
      <button aria-pressed={original} onClick={() => setOriginal(true)}>Original Message</button>
      <button aria-pressed={!original} onClick={() => setOriginal(false)}>Brief Review</button>
    </div>
    <div className={"split " + (original ? "showSource" : "showReview")}>
      <VerbatimPane result={result} active={active} edit={edit} select={id => jump(id, false)}/>
      <section className="paper review" aria-label="Brief Review">
        <div role="tablist" aria-label="Review sections">{tabs.map((name, i) =>
          <button key={name} id={name} role="tab" aria-controls="panel" aria-selected={tab === name}
            tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)} onKeyDown={e => {
              const index = ["ArrowLeft", "ArrowRight", "Home", "End"].indexOf(e.key);
              if (index < 0) return;
              e.preventDefault();
              const next = tabs[[(i + 2) % 3, (i + 1) % 3, 0, 2][index]];
              setTab(next); document.getElementById(next)?.focus();
            }}>{titles[i]}</button>)}</div>
        <div role="tabpanel" id="panel" aria-labelledby={tab} tabIndex={0} key={tab}>
          {tab === "audit" ? <AuditTab result={result} filter={filter} setFilter={setFilter}
            expanded={expanded} toggle={toggle} cite={c => jump("risk-" + c.start,true,c)} active={active} select={id => jump(id, true)} update={update}/>
            : tab === "brief" ? <BriefTab result={result} change={change} copy={copy} draft={draft} setDraft={setDraft}/>
            : <QuestionsTab contacts={contacts} localOnly={localOnly} result={result} change={change} copy={copy}/>}
        </div>
      </section>
    </div>
  </>;
}
