import { BrandLogoIcon } from "@/components/shellIcons";
import { ThemeToggle } from "@/components/ThemeToggle";
import Link from "next/link";

// Keep recovery links usable even when the client router fails to load.
// The root error boundary is included on every route.
const destinations = [
  { href: "/", label: "Open Workbench", style: "primary" },
  { href: "/evidence", label: "Evidence", style: "quiet" },
];

export default function NotFound() {
  return <div className="workspace info">
    <header className="mast">
      <Link prefetch={false} className="brand" href="/"><span><BrandLogoIcon size={20}/></span>BriefReady</Link>
      <div className="mastTools"><ThemeToggle/></div>
    </header>
    <main className="missingPage">
      <h1><span>404</span> Page not found</h1>
      <p>We couldn’t find that page. Your workbench draft stays in this tab.</p>
      <div className="filters">
        {destinations.map(link => <Link prefetch={false} href={link.href} key={link.href} className={link.style}>{link.label}</Link>)}
      </div>
    </main>
    <footer><span>Drafts stay in this tab until cleared or closed.</span></footer>
  </div>;
}
