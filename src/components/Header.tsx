import { ThemeToggle } from "./ThemeToggle";
import { FileCheck2, ShieldCheck, RotateCcw } from "lucide-react";

export function Navigation({ privacy, links }: { privacy: () => void; links: React.ReactNode }) {
  return <nav aria-label="Main">{links}<button aria-label="Privacy and your data" onClick={privacy}>Privacy</button></nav>;
}
export function Footer({ privacy }: { privacy: () => void }) {
  return <footer><span>Drafts stay in this tab until cleared or closed.</span>
    <button onClick={privacy}>Privacy and your data</button></footer>;
}

export default function Header({ dirty, clear, privacy, links }: { links: React.ReactNode; dirty: boolean; clear: () => void; privacy: () => void }) {
  return <header className="mast">
    <div className="brand"><span><FileCheck2 size={20}/></span><h1>BriefReady</h1></div>
    <div className="mastTools">
      <span className="privacy"><ShieldCheck aria-hidden="true" size={16}/> No server storage</span>
      {dirty && <button className="quiet" onClick={clear}><RotateCcw size={15}/>Clear Session</button>}
      <ThemeToggle/>
    </div>
    <Navigation links={links} privacy={privacy}/>
  </header>;
}
