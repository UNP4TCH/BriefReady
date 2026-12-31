import { FileCheck2, ShieldCheck, RotateCcw } from "lucide-react";

export function Navigation({ privacy, links }: { privacy: () => void; links: React.ReactNode }) {
  return <nav aria-label="Main">{links}<button onClick={privacy}>Privacy and your data</button></nav>;
}
export function Footer({ privacy }: { privacy: () => void }) {
  return <footer>CODE VERSE <span>Drafts stay in this tab until cleared or closed.</span>
    <button onClick={privacy}>Privacy and your data</button></footer>;
}

export default function Header({ dirty, clear, privacy, links }: { links: React.ReactNode; dirty: boolean; clear: () => void; privacy: () => void }) {
  return <header className="mast">
    <div className="brand"><span><FileCheck2 size={29}/></span><h1>BriefReady</h1></div>
    <div className="flex items-center gap-3">
      <span className="privacy"><ShieldCheck aria-hidden="true" size={16}/> No server drafts</span>
      {dirty && <button className="quiet" onClick={clear}><RotateCcw size={15}/>Clear Session</button>}
    </div>
    <Navigation links={links} privacy={privacy}/>
    <p>Paste a raw client message to separate confirmed scope from assumptions.</p>
    <p className="privacyDetail">BriefReady doesn’t save requests on its servers or log client text. AI extraction sends your message to Google Gemini. Local fallback runs without AI, sometimes after a failed Gemini request. Drafts stay in this tab’s sessionStorage until cleared or closed.</p>
  </header>;
}
