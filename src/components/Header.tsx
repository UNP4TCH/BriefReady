import { ThemeToggle } from "./ThemeToggle";
import { BrandLogoIcon, RotateCcwIcon, ShieldCheckIcon } from "./shellIcons";

export function Navigation({ privacy, links }: { privacy: () => void; links: React.ReactNode }) {
  return <nav aria-label="Main">{links}<button aria-label="Privacy and your data" onClick={privacy}>Privacy</button></nav>;
}
export function Footer({ privacy }: { privacy: () => void }) {
  return <footer><span>Drafts stay in this tab until cleared or closed.</span>
    <button onClick={privacy}>Privacy and your data</button></footer>;
}

export default function Header({ dirty, clear, privacy, links }: { links: React.ReactNode; dirty: boolean; clear: () => void; privacy: () => void }) {
  return <header className="mast">
    <div className="brand"><span><BrandLogoIcon size={20}/></span><h1>BriefReady</h1></div>
    <Navigation links={links} privacy={privacy}/>
    <div className="mastTools">
      <span className="privacyNote"><ShieldCheckIcon size={14}/><span>No server storage</span></span>
      {dirty && <button className="ghost" aria-label="Clear session" title="Clear session" onClick={clear}><RotateCcwIcon size={14}/><span>Clear session</span></button>}
      <ThemeToggle/>
    </div>
  </header>;
}
