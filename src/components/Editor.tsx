import { useLayoutEffect, useRef } from "react";
import type { DraftResult } from "@/lib/workbench";

export type EditorProps = {
  result: DraftResult;
  change: (result: DraftResult) => void;
  copy: (text: string) => void;
};

export default function Editor({ label, value, placeholder, change }: {
  label: string; value: string; placeholder?: string; change: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const field = ref.current!;
    function resize() {
      field.style.height = "auto";
      field.style.height = field.scrollHeight + 2 + "px";
    }
    resize();
    const observer = new ResizeObserver(() => {
      if (field.clientWidth) resize();
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [value]);
  return <textarea className="inlineEditor" aria-label={label} rows={1} ref={ref}
    value={value} placeholder={placeholder} onChange={e => change(e.target.value)}/>;
}
