"use client";
import NavLinks from "./NavLinks";
import Link from "next/link";

import { useState } from "react";
import { Footer, Navigation } from "./Header";
import PrivacyModal, { usePrivacy } from "./PrivacyModal";

export default function InfoShell({ children }: { children: React.ReactNode }) {
  const privacy = usePrivacy();
  const [message,show] = useState("");
  return <div className="workspace info">
    <header className="mast"><Link prefetch={false} className="brand" href="/">BriefReady</Link><Navigation links={<NavLinks/>} privacy={privacy.open}/></header>
    <PrivacyModal privacy={privacy} wipe={() => {
      try { sessionStorage.removeItem("briefready.session.v1"); show("Session cleared"); }
      catch { show("Tab storage unavailable."); }
    }}/>
    <main><p role="status">{message}</p>{children}</main>
    <Footer privacy={privacy.open}/>
  </div>;
}
