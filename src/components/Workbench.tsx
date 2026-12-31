"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import Toast from "./Toast";
import type { AnalysisResult } from "@/types/brief";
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
  const [analysisResult, setResult] = useState<AnalysisResult | null>(null);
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
        if (stored) {
          const { Session } = await loadReview();
          if (cancelled) return;
          const saved = Session.parse(JSON.parse(stored));
          setEditing(saved.editing); setRawText(saved.rawText); setResult(saved.analysisResult);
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
      else sessionStorage.setItem(sessionKey, JSON.stringify({ rawText, editing, analysisResult, activeTab, activeHighlightId, draft }));
    } catch {
      queueMicrotask(() => notify({ text: "Tab storage unavailable. Copy your work before refreshing." }));
    }
  }, [ready, editing, rawText, analysisResult, activeTab, activeHighlightId, draft]);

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

  function accept(result: AnalysisResult) {
    setDraft(""); setEditing(false); setTab("audit"); highlight("");
    setResult(result);
    requestAnimationFrame(() => document.getElementById("audit")?.focus({ preventScroll: true }));
  }

  function reset(clear: boolean) {
    cancelAnalysis();
    setEditing(!clear);
    if (clear) {
      setRawText(""); setResult(null); setDraft(""); setTab("audit"); highlight("");
      notify({ text: "Session cleared" });
    }
    requestAnimationFrame(() => document.getElementById("request")?.focus());
  }

  async function localAnalysis() {
    const controller = new AbortController();
    current.current = controller;
    try {
      const { analyzeLocally } = await loadReview();
      if (!controller.signal.aborted) accept(analyzeLocally(rawText));
    } catch {
      if (!controller.signal.aborted) setError("Local analysis unavailable. Please retry.");
    }
  }

  async function analyze() {
    setLimited(false);
    const controller = new AbortController();
    current.current = controller;
    loading(true); stage(0); setError("");
    const timer = setInterval(() => stage(previous => Math.min(previous + 1, 3)), 750);
    try {
      const [response, { AnalysisResultSchema }] = await Promise.all([
        fetch("/api/analyze", { method: "POST", signal: controller.signal,
          headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rawText }) }),
        loadReview(),
      ]);
      if (response.status === 429) {
        if (controller.signal.aborted) return;
        setLimited(true);
        const retry = Number(response.headers.get("Retry-After"));
        setError(retry > 0 && Number.isFinite(retry) ? "Request limit reached. Retry in " + retry + " seconds."
          : "Request limit reached. Please retry later or run local analysis.");
        return;
      }
      if (!response.ok) throw new Error();
      const data = AnalysisResultSchema.parse(await response.json());
      if (!controller.signal.aborted) accept(data);
    } catch {
      if (!controller.signal.aborted) setError("Analysis failed. Your message is still here. Please try again.");
    } finally {
      clearInterval(timer);
      if (current.current === controller) { current.current = null; loading(false); }
    }
  }

  const reviewing = analysisResult && !editing;
  return <div className={reviewing ? "workspace reviewing" : "workspace"}>
    <Header dirty={!!rawText || !!analysisResult} clear={() => reset(true)}/>
    <main inert={!ready}><Suspense fallback={<p role="status">Loading review…</p>}>{reviewing
      ? <SplitWorkbench result={analysisResult} change={setResult} tab={activeTab} setTab={setTab}
          active={activeHighlightId} highlight={highlight} edit={() => reset(false)}
          draft={draft} setDraft={setDraft} copy={copy}/>
      : <InputWorkspace returnToReview={editing && analysisResult ? returnToReview : undefined} text={rawText} change={text => { setRawText(text); setError(""); }}
          loading={isAnalyzing} stage={loadingStage} error={error} analyze={analyze}
          local={limited ? localAnalysis : undefined}/>}
    </Suspense></main>
    <footer>CODE VERSE <span>Drafts stay in this tab until cleared or closed.</span></footer>
    <Toast message={message} dismiss={dismiss}/>
  </div>;
}
