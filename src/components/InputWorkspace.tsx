import LocalIntakeHub from "./LocalIntakeHub";
import { LocalToggle, PrivacyNotice } from "./PrivacyModal";
import type { ProjectType } from "@/types/brief";
import ProjectSelector from "./ProjectSelector";
import { useEffect, useRef, useState } from "react";
import { ListChecksIcon, LoaderIcon, ShieldAlertIcon, ShieldCheckIcon } from "./shellIcons";
import type { SamplePreset } from "@/data/samplePresets";
import { detectPII, redactPII } from "@/lib/piiDetector";

export const stages = ["Scanning signals", "Extracting quotes", "Verifying evidence", "Building brief"];

const projectLabels: Record<ProjectType, string> = {
  auto: "Auto", website: "Website", mobile_app: "Mobile app", web_app: "Web app",
  dashboard_data: "Dashboard/data", video_design: "Video/design", other: "Other",
};

const Chevron = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>;

export type IntakeContent = {
  samples: (Pick<SamplePreset, "id" | "label" | "badge" | "text"> & { icon: React.ReactNode })[];
  dock: { save: React.ReactNode; open: React.ReactNode; browse: React.ReactNode; formats: React.ReactNode[] };
};

type Props = IntakeContent & {
  sessionActions?: React.ReactNode;
  runDemo?: (text: string) => void;
  localOnly: boolean; onLocal: (v: boolean) => void; project: ProjectType; choose: (p: ProjectType) => void; restored?: string;
  mask: boolean; toggleMask: (value: boolean) => void; text: string; change: (value: string) => void; analyze: () => void;
  loading: boolean; stage: number; error: string; local?: () => void; returnToReview?: () => void;
};

function samplePreview(raw: string): string {
  const cleaned = raw.replace(/^\[\d{1,2}:\d{2}\s?[AP]M,\s?[^\]]+\]\s*[^:]+:\s*/gm, "").replace(/\s+/g, " ").trim();
  return cleaned.length > 88 ? cleaned.slice(0, 85).trimEnd() + "…" : cleaned;
}

export default function InputWorkspace({ samples, dock, sessionActions, runDemo, localOnly, onLocal, project, choose, restored, mask, toggleMask, text, change, analyze, loading, stage, error, local, returnToReview }: Props) {
  const [intakeBusy, lock] = useState(false);
  const [tooLong, warn] = useState(false);
  const [original, remember] = useState<string | null>(null);
  const [redactionError, report] = useState(false);
  const typeMenu = useRef<HTMLDetailsElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLSpanElement>(null);
  const glowFrame = useRef(0);
  useEffect(() => () => { if (glowFrame.current) cancelAnimationFrame(glowFrame.current); }, []);
  function moveGlow(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || !matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    const host = heroRef.current, glow = glowRef.current;
    if (!host || !glow) return;
    const rect = host.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (glowFrame.current) cancelAnimationFrame(glowFrame.current);
    glowFrame.current = requestAnimationFrame(() => {
      glow.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      host.dataset.glow = "on";
      glowFrame.current = 0;
    });
  }
  function hideGlow() {
    if (glowFrame.current) { cancelAnimationFrame(glowFrame.current); glowFrame.current = 0; }
    if (heroRef.current) delete heroRef.current.dataset.glow;
  }
  useEffect(() => {
    function onPointer(e: PointerEvent) {
      if (typeMenu.current?.open && !typeMenu.current.contains(e.target as Node)) typeMenu.current.open = false;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && typeMenu.current?.open) {
        typeMenu.current.open = false;
        typeMenu.current.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, []);
  const pii = detectPII(text);
  const busy = loading || intakeBusy;
  function replace(value: string) {
    remember(null);
    report(false);
    warn(false);
    change(value);
  }
  function loadSample(sampleText: string) {
    replace(sampleText);
    requestAnimationFrame(() => {
      const field = document.getElementById("request") as HTMLTextAreaElement | null;
      if (!field) return;
      field.focus({ preventScroll: true });
      field.setSelectionRange(0, 0);
      field.scrollTop = 0;
      field.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    });
  }
  function redact() {
    if (busy) return;
    const redacted = redactPII(text);
    if (redacted.length > 8000) {
      report(true);
      return;
    }
    remember(text);
    change(redacted);
  }
  const featured = samples.find(s => s.id === "mixed-language") ?? samples[0];
  const otherSamples = samples.filter(s => s.id !== featured?.id);
  const invalid = busy || text.trim().length < 5 || text.length > 8000;
  return <section aria-label="Request workspace"><form className="ts-proof intake" onSubmit={e => { e.preventDefault(); if (!invalid && !loading) analyze(); }}>
    <div className="heroHead" ref={heroRef} onPointerMove={moveGlow} onPointerLeave={hideGlow}>
      <span className="heroGlow" ref={glowRef} aria-hidden="true"/>
      <h2>Turn client messages into verified briefs.</h2>
      <p>Check scope against exact quotes, catch contradictions, and draft clear follow-up questions.</p>
    </div>

    <div className="uspStrip" aria-label="Example quote classification">
      <p className="uspQuote">
        “Need a <mark className="confirmed">Home page &amp; inquiry form</mark>, <mark className="unclear">clean and modern</mark> — <mark className="excluded">no online payments or blog</mark>.”
      </p>
      <div className="uspLegend" aria-hidden="true">
        <span className="confirmedText">Confirmed</span>
        <span className="unclearText">Unclear</span>
        <span className="excludedText">Excluded</span>
      </div>
    </div>

    <div className="composer">
      {returnToReview && <p className="tip">If the client answered your questions, use ReplyLoop in the Questions tab so you don’t lose your brief edits.</p>}
      {restored && restored !== text && <button type="button" disabled={busy} className="ghost restoreBtn" onClick={() => replace(restored)}>Restore masked contacts</button>}
      <div className="writing">
        <label htmlFor="request" className="sr-only">Client message</label>
        <textarea id="request" placeholder="Paste a WhatsApp message, email, or drop a .txt, .eml, image, or voice note…"
          aria-describedby="count" value={text} disabled={busy} maxLength={8000}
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
        <div className="writingMeta">
          <span className="intakeHint">Reads text, email, images, and voice locally</span>
          <div id="count" className={text.length >= 7600 ? "warning" : ""}>
            {text.length > 8000 ? "Shorten your request / " : text && invalid ? "Enter at least 5 characters / " : ""}
            {text.length.toLocaleString("en-US")} / 8,000<span className="sr-only"> characters</span>
          </div>
        </div>
      </div>

      {(pii.hasEmail || pii.hasPhone) && <div className="notice" role="status">
        <ShieldAlertIcon size={16}/>Contact details detected. {localOnly ? "Analysis stays on this device." : "Redact before sending to Google Gemini. Fallback may follow a failed request."}
        <label><input type="checkbox" checked={mask} disabled={busy} onChange={e => toggleMask(e.target.checked)}/> Mask before sending</label>
        <button type="button" disabled={busy} onClick={redact}>Permanently Redact</button>
      </div>}
      {redactionError && <p role="alert">Redaction would exceed 8,000 characters. Your message is unchanged. Shorten it or redact manually.</p>}
      {original !== null && <button type="button" disabled={busy} className="ghost restoreBtn" onClick={() => replace(original)}>Undo Redact</button>}
      {error && <p role="alert">{error}</p>}
      {local && <button className="quiet fallbackBtn" type="button" disabled={invalid} onClick={local}>Run Local Fallback Analysis</button>}

      <div className="composerBar">
        <div className="composerControls">
          <LocalIntakeHub dock={dock} change={replace} disabled={loading} lock={lock}/>
          <span className="barDivider" aria-hidden="true"/>
          <details className="typePicker" ref={typeMenu}>
            <summary aria-disabled={busy} onClick={e => { if (busy) e.preventDefault(); }}>
              <span>Project type: {projectLabels[project]}</span><Chevron/>
            </summary>
            <div className="typeDrawer">
              <ProjectSelector value={project} change={next => { choose(next); if (typeMenu.current) typeMenu.current.open = false; }} disabled={busy}/>
            </div>
          </details>
        </div>
        <div className="composerSubmit">
          {returnToReview && <button className="ghost" type="button" onClick={returnToReview}>Return to Review</button>}
          <span className={"analyzePrivacy " + (localOnly ? "good" : "")}>
            <ShieldCheckIcon size={13}/>{localOnly ? "On-device analysis" : mask ? "Gemini AI (masked)" : "Gemini AI"}
          </span>
          <div className="sr-only" role="status" aria-live="polite">{loading ? stages[stage] : ""}</div>
          <button className="primary ts-button" disabled={invalid || loading}>
            {loading ? <><LoaderIcon className="motion-safe:animate-spin" size={16}/>{stages[stage]}</> : <>Analyze Request <kbd aria-hidden="true">Ctrl+Enter</kbd></>}
          </button>
        </div>
      </div>
    </div>

    <div className="composerMeta">
      <div className="composerMetaLeft">
        <LocalToggle active={localOnly} toggle={onLocal} disabled={busy}/>
        <span className="mobileTrust"><ShieldCheckIcon size={13}/>No server storage</span>
      </div>
      {sessionActions && <div className="composerMetaTools">{sessionActions}</div>}
    </div>

    {featured && <div className="conflictDemo" role="region" aria-label="Featured on-device conflict demo">
      <div className="conflictDemoCopy">
        <span className="demoIcon" aria-hidden="true">{featured.icon}</span>
        <div>
          <div className="demoTitleRow">
            <strong>Try the conflict demo</strong>
            <span className="demoTag">On-device demo</span>
          </div>
          <p>Spot a hard contradiction (blog requested, then excluded), speed vs. budget tension, and Hinglish cues — no API call.</p>
        </div>
      </div>
      <button type="button" className="quiet demoBtn" disabled={busy}
        onClick={() => { if (runDemo) runDemo(featured.text); else loadSample(featured.text); }}>
        Run on-device demo
      </button>
    </div>}

    <PrivacyNotice/>

    <div className="samples">
      <div className="samplesHead">
        <h2><ListChecksIcon size={17}/>More sample requests</h2>
        <p>Load a scenario to inspect exclusions, vague wording, and local parsing.</p>
      </div>
      {otherSamples.map(p => <button type="button" key={p.id} disabled={busy}
        aria-pressed={text === p.text} onClick={() => loadSample(p.text)}>
        <span className="sampleLead">
          {p.icon}
          <strong>{p.label}</strong>
          <span className="sampleKind" data-kind={p.id}>{p.badge}</span>
        </span>
        <span className="samplePreview">{samplePreview(p.text)}</span>
      </button>)}
    </div>
  </form></section>;
}
