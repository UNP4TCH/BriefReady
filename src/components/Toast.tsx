import { useEffect } from "react";
import { CloseIcon } from "./shellIcons";

export default function Toast({ message, dismiss }: {
  message: { text: string } | null; dismiss: () => void;
}) {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(dismiss, 2500);
    return () => clearTimeout(timer);
  }, [message, dismiss]);

  return <div role="status" aria-live="polite" aria-atomic="true">
    {message && <div className="toast">{message.text}
      <button onClick={dismiss} aria-label="Dismiss notification"><CloseIcon size={17}/></button>
    </div>}
  </div>;
}
