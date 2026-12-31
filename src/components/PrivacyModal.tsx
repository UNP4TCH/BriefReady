"use client";

import { useEffect, useRef, useState } from "react";

const preference = "briefready.localOnly";
export function usePrivacy() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [localOnly, set] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      try { set(sessionStorage.getItem(preference) === "1"); } catch { set(true); }
    });
  }, []);
  function toggle(value: boolean) {
    set(value);
    try {
      if (value) sessionStorage.setItem(preference, "1");
      else sessionStorage.removeItem(preference);
    } catch { /* The preference stays in memory. */ }
  }
  return { dialog, localOnly, toggle, open: () => dialog.current?.showModal() };
}

export function PrivacyNotice() {
  return <p className="privacyDetail">BriefReady doesn’t save requests on its servers or log client text. AI extraction sends your message to Google Gemini. Local fallback runs without AI, sometimes after a failed Gemini request. Drafts stay in this tab’s sessionStorage until cleared or closed.</p>;
}

export function LocalToggle({ active, toggle, disabled }: { active: boolean; toggle: (v: boolean) => void; disabled?: boolean }) {
  return <label className="local"><input type="checkbox" checked={active} disabled={disabled}
    onChange={e => toggle(e.target.checked)}/> Local Only Mode (No AI)</label>;
}

export default function PrivacyModal({ privacy, wipe }: { privacy: ReturnType<typeof usePrivacy>; wipe: () => void }) {
  const { dialog, localOnly, toggle } = privacy;
  return <dialog ref={dialog} aria-labelledby="privacyTitle" className="paper privacyModal">
    <h2 id="privacyTitle">Privacy and your data</h2>
    <h3>On your device</h3>
    <p>WhatsApp exports, email files, screenshots and voice notes are read in your browser. Raw files stay on this device.
      Voice transcription downloads model files from Hugging Face. Draft recovery uses this tab’s sessionStorage.
      Downloaded sessions contain your text and edits. Keep these files private.</p>
    <h3>BriefReady servers</h3>
    <p>No accounts, database or analytics trackers. We don’t log client messages, quotes or briefs.</p>
    <h3>Google Gemini</h3>
    <p>AI analysis sends the text in the request or reply box after masking or redaction to Google Gemini over HTTPS.
      Google may use free-tier prompts to improve its products. A fallback can follow an attempted AI request.
      Keep confidential and personal information out of the free tier. Use Local Only Mode for NDA-bound work.
      {" "}<a href="https://aistudio.google.com/docs/terms" target="_blank" rel="noreferrer">Gemini API terms</a></p>
    <h3>Your controls</h3>
    <LocalToggle active={localOnly} toggle={toggle}/>
    <p>Local Only Mode runs analysis and reply checks on this device without sending text to BriefReady or Gemini.
      Wiping clears the tab draft, including edits and undo history. Your privacy preference stays on this tab.</p>
    <div className="filters">
      <button className="quiet danger" onClick={() => { wipe(); dialog.current?.close(); }}>Wipe Current Session</button>
      <button className="primary" onClick={() => dialog.current?.close()}>Close</button>
    </div>
  </dialog>;
}
