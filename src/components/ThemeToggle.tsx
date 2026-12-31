"use client";

import { useEffect, useState } from "react";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  function apply(value: boolean) {
    document.documentElement.dataset.theme = value ? "dark" : "light";
    setDark(value);
  }
  useEffect(() => {
    let theme = document.documentElement.dataset.theme;
    try { theme = sessionStorage.getItem("briefready.theme") ?? theme; } catch { /* Tab storage unavailable. */ }
    queueMicrotask(() => apply(theme === "dark"));
  }, []);
  return <button className="theme" type="button" aria-label="Dark mode" aria-pressed={dark}
    title={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={() => {
      apply(!dark);
      try { sessionStorage.setItem("briefready.theme", dark ? "light" : "dark"); } catch { /* In-memory only. */ }
    }}/>;
}
