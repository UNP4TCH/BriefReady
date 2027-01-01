import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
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
const shortTitles = ["Audit", "Brief", "Questions"];
export type Tab = typeof tabs[number];

type Props = {
  contacts: import("@/lib/piiDetector").MaskSession;
  copy: (text: string) => void; draft: string; setDraft: (value: string) => void;
  localOnly: boolean; result: DraftResult; change: (r: DraftResult) => void; edit: () => void;
  active: string; highlight: (id: string) => void; tab: Tab; setTab: (tab: Tab) => void;
  sessionTools?: React.ReactNode;
};

const projectLabels: Record<string, string> = {
  auto: "Auto", website: "Website", mobile_app: "Mobile app", web_app: "Web app",
  dashboard_data: "Dashboard/data", video_design: "Video/design", other: "Other",
};

export default function SplitWorkbench({ contacts, localOnly, result, change, edit, active, highlight, tab, setTab, copy, draft, setDraft, sessionTools }: Props) {
  const [original, setOriginal] = useState(false);
  const [filter, setFilter] = useState("All");
  const [expanded, toggle] = useState(false);
  const typeMenu = useRef<HTMLDetailsElement>(null);
  const sessionMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function onPointer(e: PointerEvent) {
      if (typeMenu.current?.open && !typeMenu.current.contains(e.target as Node)) typeMenu.current.open = false;
      if (sessionMenu.current?.open && !sessionMenu.current.contains(e.target as Node)) sessionMenu.current.open = false;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (typeMenu.current?.open) { typeMenu.current.open = false; typeMenu.current.querySelector("summary")?.focus(); }
        if (sessionMenu.current?.open) { sessionMenu.current.open = false; sessionMenu.current.querySelector("summary")?.focus(); }
      }
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, []);

  function jump(id: string, source: boolean, citation?: {start: number; end: number; quote: string}) {
    highlight(id);
    setOriginal(source);
    if (!source) { setTab("audit"); setFilter("All"); }
    requestAnimationFrame(() => {
      const item = citation ? { offset: citation, verbatimQuote: citation.quote } : result.slots.flatMap(s => s.items).concat(result.exclusions).find(i => i.id === id);
      const escaped = CSS.escape(id);
      const target = document.querySelector<HTMLElement>(source ? '[data-source="' + escaped + '"]' : '[data-audit="' + escaped + '"]');
      if (!target && source && item && citation) {
        const conflictTarget = document.querySelector<HTMLElement>('[data-source="conflict-src-' + citation.start + '"]');
        if (conflictTarget) {
          conflictTarget.focus({ preventScroll: true });
          conflictTarget.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" });
          return;
        }
      }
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
    });
  }

  function update(id: string, status: SlotAudit["status"], quote?: string) {
    const next = overrideItem(result, id, status, quote);
    change(next);
    setFilter("All");
    if (result.quarantined.some(q => q.id === id)) jump("review-" + id, false);
  }

  return <>
    <div className="reviewBar">
      <details className="typePicker" ref={typeMenu}>
        <summary><span>{result.meta.selectedProjectType === "auto"
          ? `Project type: ${projectLabels[result.meta.resolvedProjectType] ?? "Auto"}`
          : `Project type: ${projectLabels[result.meta.selectedProjectType]}`}</span><ChevronDown size={13} aria-hidden="true"/></summary>
        <div className="typeDrawer">
          <ProjectSelector value={result.meta.selectedProjectType} resolved={result.meta.resolvedProjectType}
            change={choice => { change(changeProfile(result, choice)); if (typeMenu.current) typeMenu.current.open = false; }}/>
        </div>
      </details>
      <div className="desktopSessionTools">{sessionTools}</div>
      <details className="mobileSessionMenu" ref={sessionMenu}>
        <summary>Session<ChevronDown size={13} aria-hidden="true"/></summary>
        <div className="sessionPop">{sessionTools}</div>
      </details>
    </div>
    <ReadinessBar result={result} risks={() => {
      setOriginal(false); setTab("audit"); setFilter("All");
      requestAnimationFrame(() => document.getElementById("risks")?.focus());
    }} open={() => {
      setOriginal(false); setTab("audit"); setFilter("All"); toggle(true);
      requestAnimationFrame(() => document.getElementById("drawer")?.focus());
    }} questions={() => {
      setOriginal(false); setTab("questions");
      requestAnimationFrame(() => document.getElementById("questions")?.focus());
    }}/>
    <div className="switcher">
      <button aria-pressed={original} onClick={() => setOriginal(true)}>Original Message</button>
      <button aria-pressed={!original} onClick={() => setOriginal(false)}>Brief Review</button>
    </div>
    <div className={"split " + (original ? "showSource" : "showReview")}>
      <VerbatimPane key={result.meta.hasWhatsAppFormatting ? "wa" : "txt"} result={result} active={active} edit={edit} select={id => jump(id, false)}
        onRisk={() => { setOriginal(false); setTab("audit"); setFilter("All"); requestAnimationFrame(() => document.getElementById("risks")?.focus()); }}/>
      <section className="paper review" aria-label="Brief Review">
        <div role="tablist" aria-label="Review sections">{tabs.map((name, i) =>
          <button key={name} id={name} role="tab" aria-label={titles[i]} aria-controls="panel" aria-selected={tab === name}
            tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)} onKeyDown={e => {
              const index = ["ArrowLeft", "ArrowRight", "Home", "End"].indexOf(e.key);
              if (index < 0) return;
              e.preventDefault();
              const next = tabs[[(i + 2) % 3, (i + 1) % 3, 0, 2][index]];
              setTab(next); document.getElementById(next)?.focus();
            }}><span className="tabFull">{titles[i]}</span><span className="tabShort" aria-hidden="true">{shortTitles[i]}</span></button>)}</div>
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
