"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import Toast from "./Toast";
import { samplePresets } from "@/data/samplePresets";
import { Limited, requestAnalysis } from "./requestAnalysis";
import { maskPII, restorePII } from "@/lib/piiDetector";
import type { DraftResult } from "@/lib/workbench";
import type { ProjectType } from "@/types/brief";
import Header from "./Header";
import InputWorkspace from "./InputWorkspace";
import type { Tab } from "./SplitWorkbench";

const sessionKey = "briefready.session.v1";
const loadReview = () => import("./review");
const SplitWorkbench = lazy(loadReview);

export default function Workbench() {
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
  const localOnly = false;
  const update = (next: DraftResult) => {
    setResult(next); setRawText(next.rawText); choose(next.meta.selectedProjectType);
  };
  const [activeTab, setTab] = useState<Tab>("audit");
  const [activeHighlightId, highlight] = useState("");
  const [isAnalyzing, loading] = useState(false);
  const [loadingStage, stage] = useState(0);
  const [error, setError] = useState("");
  const [limited, setLimited] = useState(false);
  const current = useRef<AbortController | null>(null);

  useEffect(() => {
    // Hydrate before enabling writes, so an empty first render cannot erase a draft.
    let cancelled = false;
    queueMicrotask(async () => {
      if (cancelled) return;
      try {
        const stored = sessionStorage.getItem(sessionKey);
        const query = new URLSearchParams(location.search);
        const sample = samplePresets.find(p => p.id === query.get("preset"));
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
  }, []);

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
    if (analysisResult) setRawText(analysisResult.rawText);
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
      choose("auto"); remember(new Map()); toggleMask(true);
      setRawText(""); setResult(null); setDraft(""); setTab("audit"); highlight("");
      notify({ text: "Session cleared" });
    }
    requestAnimationFrame(() => document.getElementById("request")?.focus());
  }

  async function analyze(forceLocal = false) {
    setLimited(false);
    const { masked, map } = maskPII(rawText);
    if (mask && masked.length > 8000) {
      setError("Masking would exceed 8,000 characters. Please shorten the message.");
      return;
    }
    const controller = new AbortController();
    current.current = controller;
    loading(true); stage(0); setError("");
    const timer = setInterval(() => stage(previous => Math.min(previous + 1, 3)), 750);
    try {
      const data = await requestAnalysis(mask ? masked : rawText, project, localOnly || forceLocal, controller.signal,
        forceLocal ? "RATE_LIMIT" : "LOCAL_ONLY");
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

  const reviewing = analysisResult && !editing;
  return <div className={reviewing ? "workspace reviewing" : "workspace"}>
    <Header dirty={!!rawText || !!analysisResult} clear={() => reset(true)}/>
    <main inert={!ready}><Suspense fallback={<p role="status">Loading review…</p>}>{reviewing
      ? <SplitWorkbench result={analysisResult} change={update} localOnly={localOnly} tab={activeTab} setTab={setTab}
          active={activeHighlightId} highlight={highlight} edit={() => reset(false)}
          draft={draft} setDraft={setDraft} copy={copy}/>
      : <InputWorkspace project={project} choose={choose} mask={mask} toggleMask={toggleMask}
          restored={tokens.size && analysisResult?.rawText === rawText ? restorePII(rawText, tokens) : undefined}
          returnToReview={editing && analysisResult ? returnToReview : undefined} text={rawText} change={text => { setRawText(text); setError(""); }}
          loading={isAnalyzing} stage={loadingStage} error={error} analyze={analyze}
          local={limited ? () => analyze(true) : undefined}/>}
    </Suspense></main>
    <footer>CODE VERSE <span>Drafts stay in this tab until cleared or closed.</span></footer>
    <Toast message={message} dismiss={dismiss}/>
  </div>;
}
