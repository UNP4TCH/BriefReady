import Link from "next/link";

export default function NavLinks() {
  return <>
    <Link prefetch={false} href="/">Workbench</Link>
    <Link prefetch={false} href="/how-it-works">How it works</Link>
    <Link prefetch={false} href="/evidence">Evidence</Link>
  </>;
}
