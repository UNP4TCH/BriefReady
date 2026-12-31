import { FileCheck2, ShieldCheck, RotateCcw } from "lucide-react";

export default function Header({ dirty, clear }: { dirty: boolean; clear: () => void }) {
  return <header className="mast">
    <div className="brand"><span><FileCheck2 size={29}/></span><h1>BriefReady</h1></div>
    <div className="flex items-center gap-3">
      <span className="privacy"><ShieldCheck aria-hidden="true" size={16}/> No server drafts</span>
      {dirty && <button className="quiet" onClick={clear}><RotateCcw size={15}/>Clear Session</button>}
    </div>
    <p>Paste a raw client message to separate confirmed scope from assumptions.</p>
    <p className="privacyDetail">BriefReady doesn’t save requests on its servers or log client text. AI extraction sends your message to Google Gemini. Local fallback runs without AI, sometimes after a failed Gemini request. Drafts stay in this tab’s sessionStorage until cleared or closed.</p>
  </header>;
}
