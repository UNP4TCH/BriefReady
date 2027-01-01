"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import Toast from "./Toast";
import type { IntakeContent } from "./InputWorkspace";
import { Limited, requestAnalysis } from "./requestAnalysis";
import { maskPII, restorePII } from "@/lib/piiDetector";
import type { DraftResult } from "@/lib/workbench";
import type { ProjectType } from "@/types/brief";
import Header, { Footer } from "./Header";
import PrivacyModal, { LocalToggle, PrivacyNotice, usePrivacy } from "./PrivacyModal";
import { SESSION_BYTES } from "@/data/sessionLimits";
import type { SavedSession } from "@/lib/sessionFile";
import InputWorkspace from "./InputWorkspace";
import type { Tab } from "./SplitWorkbench";

const sessionKey = "briefready.session.v1";
const loadReview = () => import("./review");
const SplitWorkbench = lazy(loadReview);

export default function Workbench({ children, links, samples, dock }: IntakeContent & { links: React.ReactNode; children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [message, notify] = useState<{ text: string } | null>(null);
  const dismiss = useCallback(() => notify(null), []);
  const [rawText, setRawText] = useState("");
  const [analysisResult, setResult] = useState<DraftResult | null>(null);
  const [project, choose] = useState<ProjectType>("auto");
  const [mask, toggleMask] = useState(true);
  const [tokens, remember] = useState(new Map<string,string>());
  const [autorun, schedule] = useState(false);
  const current = useRef<AbortController | null>(null);
  const privacy = usePrivacy();
  const { localOnly } = privacy;
  useEffect(() => {
    if (localOnly) {
      current.current?.abort();
      // Load the browser engine when the user opts in, before they start an analysis.
      void loadReview().catch(() => notify({ text: "Local analysis could not load. Check your connection." }));
    }
  }, [localOnly]);
  const [generation, renew] = useState(0);
  const [fileError, fileProblem] = useState("");
  const openFile = useRef<HTMLInputElement>(null);
  const fileJob = useRef(0);
  const update = (next: DraftResult) => {
    setResult(next); setRawText(next.rawText); choose(next.meta.selectedProjectType);
  };
  const [activeTab, setTab] = useState<Tab>("audit");
  const [activeHighlightId, highlight] = useState("");
  const [isAnalyzing, loading] = useState(false);
  const [loadingStage, stage] = useState(0);
  const [error, setError] = useState("");
  const [limited, setLimited] = useState(false);

  useEffect(() => {
    // Hydrate before enabling writes, so an empty first render cannot erase a draft.
    let cancelled = false;
    queueMicrotask(async () => {
      if (cancelled) return;
      try {
        const stored = sessionStorage.getItem(sessionKey);
        const query = new URLSearchParams(location.search);
        const sample = samples.find(p => p.id === query.get("preset"));
        if (sample && !stored) {
          setRawText(sample.text);
          schedule(query.get("autorun") === "1");
          history.replaceState(null, "", location.pathname);
        } else if (stored) {
          const { Session } = await loadReview();
          if (cancelled) return;
          const saved = Session.parse(JSON.parse(stored));
          choose(saved.project); setEditing(saved.editing); setRawText(saved.rawText); setResult(saved.analysisResult);
          setTab(saved.activeTab); highlight(saved.activeHighlightId); setDraft(saved.draft);
          notify({ text: "Session restored" });
        }
      } catch {
        notify({ text: "Session recovery unavailable" });
      }
      setReady(true);
    });
    return () => { cancelled = true; };
  }, [samples]);

  useEffect(() => {
    if (!ready) return;
    try {
      if (!rawText && !analysisResult) sessionStorage.removeItem(sessionKey);
      else sessionStorage.setItem(sessionKey, JSON.stringify({ project, rawText, editing, analysisResult, activeTab, activeHighlightId, draft }));
    } catch {
      queueMicrotask(() => notify({ text: "Tab storage unavailable. Copy your work before refreshing." }));
    }
  }, [ready, project, editing, rawText, analysisResult, activeTab, activeHighlightId, draft]);

  useEffect(() => {
    if (ready && autorun) {
      const timer = setTimeout(() => {
        schedule(false);
        document.querySelector<HTMLFormElement>("form.intake")?.requestSubmit();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [ready, autorun]);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify({ text: "Copied!" });
    } catch {
      notify({ text: "Copy failed. Check browser clipboard permissions." });
    }
  }

  function cancelAnalysis() {
    current.current?.abort();
    current.current = null;
    loading(false); setError(""); setLimited(false);
  }

  function returnToReview() {
    cancelAnalysis();
    if (analysisResult) update(analysisResult);
    setEditing(false);
    requestAnimationFrame(() => document.getElementById(activeTab)?.focus());
  }

  function accept(result: DraftResult) {
    setDraft(""); setEditing(false); setTab("audit"); highlight("");
    update(result);
    requestAnimationFrame(() => document.getElementById("audit")?.focus({ preventScroll: true }));
  }

  function reset(clear: boolean) {
    cancelAnalysis();
    setEditing(!clear);
    if (clear) {
      fileJob.current++;
      try { sessionStorage.removeItem(sessionKey); } catch { /* Browser storage is disabled. */ }
      renew(n => n + 1); schedule(false); fileProblem("");
      choose("auto"); remember(new Map()); toggleMask(true);
      setRawText(""); setResult(null); setDraft(""); setTab("audit"); highlight("");
      notify({ text: "Session cleared" });
    }
    requestAnimationFrame(() => document.getElementById("request")?.focus());
  }

  async function analyze(forceLocal = false, overrideText?: string, forceReason?: "LOCAL_ONLY" | "RATE_LIMIT") {
    const sourceText = overrideText ?? rawText;
    setLimited(false);
    const { masked, map } = maskPII(sourceText);
    if (mask && masked.length > 8000) {
      setError("Masking would exceed 8,000 characters. Please shorten the message.");
      return;
    }
    const controller = new AbortController();
    current.current = controller;
    loading(true); stage(0); setError("");
    const timer = setInterval(() => stage(previous => Math.min(previous + 1, 3)), 750);
    try {
      const reason = forceReason ?? (forceLocal ? "RATE_LIMIT" : "LOCAL_ONLY");
      const data = await requestAnalysis(mask ? masked : sourceText, project, localOnly || forceLocal, controller.signal, reason);
      if (!controller.signal.aborted) {
        remember(mask ? map : new Map());
        accept(data);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setLimited(err instanceof Limited);
        setError(err instanceof Limited ? err.message : "Analysis failed. Your message is still here. Please try again.");
      }
    } finally {
      clearInterval(timer);
      if (current.current === controller) { current.current = null; loading(false); }
    }
  }

  function snapshot(): SavedSession {
    return { project, rawText, editing, analysisResult, activeTab, activeHighlightId, draft };
  }

  async function save() {
    fileProblem("");
    const id = ++fileJob.current;
    try {
      const { serializeSession } = await loadReview();
      const content = await serializeSession(snapshot());
      if (id !== fileJob.current) return;
      const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "briefready-session-" + new Date().toISOString().slice(0,10) + ".json";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch { fileProblem("Could not save this session. Copy your work before leaving."); }
  }
  async function open(file: File) {
    const id = ++fileJob.current;
    fileProblem("");
    try {
      if (!file.name.toLowerCase().endsWith(".json") || file.size > SESSION_BYTES) throw new Error();
      const { parseSessionFile } = await loadReview();
      const saved = await parseSessionFile(await file.text());
      if (id !== fileJob.current) return;
      cancelAnalysis(); renew(n => n + 1); remember(new Map()); toggleMask(true);
      choose(saved.project); setEditing(saved.editing); setRawText(saved.rawText); setResult(saved.analysisResult);
      setTab(saved.activeTab); highlight(saved.activeHighlightId); setDraft(saved.draft);
      notify({ text: "Saved session opened" });
    } catch {
      if (id === fileJob.current) fileProblem("Invalid or changed session file. Choose an original BriefReady JSON download.");
    }
  }

  const reviewing = analysisResult && !editing;
  const sessionButtons = <>
    <button type="button" className="ghost toolBtn" aria-label="Save session" title="Save session JSON"
      disabled={isAnalyzing || (!rawText && !analysisResult)} onClick={save}>{dock.save}<span>Save session</span></button>
    <button type="button" className="ghost toolBtn" aria-label="Open session" title="Open saved session JSON"
      disabled={isAnalyzing} onClick={() => openFile.current?.click()}>{dock.open}<span>Open session</span></button>
  </>;
  function runDemo(sampleText: string) {
    setError("");
    setLimited(false);
    setRawText(sampleText);
    void analyze(true, sampleText, "LOCAL_ONLY");
  }

  return <div className={reviewing ? "workspace reviewing" : "workspace"}>
    <Header links={links} privacy={privacy.open} dirty={!!rawText || !!analysisResult} clear={() => reset(true)}/>
    <PrivacyModal privacy={privacy} wipe={() => reset(true)}/>
    <main inert={!ready}>
      <input ref={openFile} hidden type="file" accept=".json" aria-label="Open session JSON" onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) void open(file);
      }}/>
      {fileError && <p role="alert">{fileError}</p>}
      <Suspense key={generation} fallback={<div className="reviewSkeleton" role="status" aria-label="Loading review"><div className="skelBar"/><div className="skelGrid"><div className="skelPane"/><div className="skelPane"/></div></div>}>{reviewing
      ? <SplitWorkbench contacts={{ tokens, remember }} result={analysisResult} change={update} localOnly={localOnly} tab={activeTab} setTab={setTab}
          active={activeHighlightId} highlight={highlight} edit={() => reset(false)}
          draft={draft} setDraft={setDraft} copy={copy}
          sessionTools={<div className="reviewTools">{sessionButtons}<LocalToggle active={localOnly} toggle={privacy.toggle}/></div>}/>
      : <InputWorkspace samples={samples} dock={dock} localOnly={localOnly} onLocal={privacy.toggle} project={project} choose={choose} mask={mask} toggleMask={toggleMask}
          sessionActions={sessionButtons} runDemo={runDemo}
          restored={tokens.size && analysisResult?.rawText === rawText ? restorePII(rawText, tokens) : undefined}
          returnToReview={editing && analysisResult ? returnToReview : undefined} text={rawText} change={text => { setRawText(text); setError(""); }}
          loading={isAnalyzing} stage={loadingStage} error={error} analyze={analyze}
          local={limited ? () => analyze(true) : undefined}/>}
    </Suspense>
    {reviewing && <PrivacyNotice/>}
    {children}</main>
    <Footer privacy={privacy.open}/>
    <Toast message={message} dismiss={dismiss}/>
  </div>;
}
