"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";

export default function NavLinks() {
  const path = usePathname();
  return [ ["/", "Workbench"], ["/how-it-works", "How it works"], ["/evidence", "Evidence"] ].map(([href, label]) =>
    <Link key={href} prefetch={false} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>);
}
