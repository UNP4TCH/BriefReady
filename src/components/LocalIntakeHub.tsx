import type { IntakeContent } from "./InputWorkspace";
import { useEffect, useRef, useState } from "react";
import { languages, type Language } from "@/data/voiceLanguages";
import type { ChatSlice } from "@/lib/whatsappImport";

const sliceChoices = ["Last 15 messages", "Last 30 messages", "Last 50 messages", "Last 7 days"] as const;
const accepts = [".txt", ".eml", ".png,.jpg,.jpeg,.webp", ".mp3,.wav,.ogg,.m4a,.opus,.webm"];
const notes = ["Export chat → Without media. Read locally.", "Email file (.eml), Gmail guide, or try a sample email.",
  "Chat or email image. Read locally.", "Up to 5 min / 25 MB, heard on device (~80 MB first use, cached in your browser)."];

type SliceFn = typeof import("@/lib/whatsappImport").sliceWhatsApp;

const Chevron = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>;

export default function LocalIntakeHub({ dock, change, disabled, lock }: Pick<IntakeContent, "dock"> & {
  change: (v: string) => void; disabled: boolean; lock: (v: boolean) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const job = useRef<AbortController | null>(null);
  const [format,choose] = useState(-1);
  const [voice,setVoice] = useState<Language>("auto");
  const [ocr,setOcr] = useState("eng");
  const [status,show] = useState("");
  const [percent,progress] = useState<number>();
  const [error,report] = useState("");
  const [busy,setBusy] = useState(false);
  const [messages,setMessages] = useState<string[]>([]);
  const [slice,select] = useState<ChatSlice>("Last 15 messages");
  const [slicer,setSlicer] = useState<SliceFn | null>(null);
  const [long,preview] = useState("");
  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => {
    function onPointer(e: PointerEvent) {
      if (menu.current?.open && !menu.current.contains(e.target as Node)) menu.current.open = false;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, []);
  function cancel() {
    job.current?.abort(); setBusy(false); lock(false); show("Cancelled. Your request is unchanged.");
  }
  function browse(type = -1) {
    if (menu.current) menu.current.open = false;
    const el = picker.current!;
    el.accept = accepts[type] ?? accepts.join(",");
    el.click();
  }
  function insert(value: string, message: string) {
    if (!value.trim()) throw new Error("No readable text. Try another file or paste the message.");
    if (value.length > 8000) {
      preview(value);
      show("This text exceeds 8,000 characters. Trim the local preview before inserting.");
      return;
    }
    setMessages([]); preview(""); change(value); show(message);
  }
  async function load(file?: File) {
    if (disabled || busy) return;
    const type = file ? accepts.findIndex(a => a.split(",").some(ext => file.name.toLowerCase().endsWith(ext))) : 1;
    setMessages([]); preview(""); report(""); progress(undefined); choose(type);
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    setBusy(true); lock(true); show("Reading locally…");
    const update = (message: string, value?: number) => {
      if (!signal.aborted) { show(message); progress(value); }
    };
    try {
      if (type < 0) throw new Error("Choose a WhatsApp export, email, image or audio file.");
      if (file && type < 2 && file.size > 10 * 1024 ** 2) throw new Error("Choose a text or email export under 10 MB.");
      if (type <= 1) {
        const { readLocalText, parseWhatsApp, sliceWhatsApp } = await import("@/lib/whatsappImport");
        setSlicer(() => sliceWhatsApp);
        const raw = file ? await readLocalText(file) : (await import("@/data/sampleEmail")).sampleEmail;
        if (type === 1) {
          const { parseEml } = await import("@/lib/emlParser");
          if (!signal.aborted) insert(parseEml(raw).text,"Email read locally. Review the message before analyzing.");
        } else if (!signal.aborted) {
          const chat = parseWhatsApp(raw);
          const text = chat.join("\n");
          if (!chat.length) throw new Error("No readable messages in this export.");
          if (text.length > 8000 || raw.length > 8000) {
            setMessages(chat); show("Choose a smaller slice. Only complete messages will be inserted.");
          } else insert(text,"WhatsApp messages read locally.");
        }
      } else if (file) {
        const read = type === 2
          ? await (await import("@/lib/localOcr")).readScreenshot(file,ocr,update,signal)
          : await (await import("@/lib/localVoice")).transcribe(file,voice,update,signal);
        if (!signal.aborted) insert(read, type === 2 ? "Text read locally from screenshot — review for any OCR typos before analyzing."
          : "Voice note transcribed locally. Check the transcript before analyzing.");
      }
    } catch (e) {
      if (!signal.aborted) {
        show("");
        report(e instanceof Error && /^(Choose |No readable|Cannot decode|This browser)/.test(e.message)
          ? e.message : type === 2 ? "Couldn’t read this image. Try a clear PNG, JPEG or WebP."
          : type === 3 && e instanceof Error ? e.message : "Couldn’t read this export. Check the format and size or paste the text.");
      }
    } finally {
      if (!signal.aborted) { setBusy(false); lock(false); }
    }
  }
  const part = messages.length && slicer ? slicer(messages,slice) : { oversized: undefined, text: "", count: 0, limited: false };
  return <div className="hub" onDragOver={e => {
    e.preventDefault();
    e.currentTarget.classList.add("dragging");
  }} onDragLeave={e => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.classList.remove("dragging");
  }} onDrop={e => {
    e.currentTarget.classList.remove("dragging");
    e.preventDefault();
    if (e.dataTransfer.files.length === 1) void load(e.dataTransfer.files[0]);
    else report("Drop one file at a time.");
  }}>
    <input hidden type="file" ref={picker} aria-label="Select local file" onChange={e => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (file) void load(file);
    }}/>
    <details className="formatsMenu" ref={menu}>
      <summary aria-disabled={disabled || busy} onClick={e => { if (disabled || busy) e.preventDefault(); }}>
        {dock.browse}<Chevron/>
      </summary>
      <div className="kinds">
        <button type="button" className="browseItem" disabled={disabled || busy} onClick={() => browse()}>Browse any file</button>
        {dock.formats.map((formatLabel,i) => (
          <button type="button" key={accepts[i]} aria-pressed={format === i}
          disabled={disabled || busy} onClick={() => { if (menu.current) menu.current.open = false; choose(i); report(""); if (!i) browse(0); }}>
          {formatLabel}</button>
        ))}
      </div>
    </details>
    {format >= 0 && <p>{notes[format]}</p>}
    {format === 1 && <div>
      <button type="button" className="quiet" disabled={disabled || busy} onClick={() => browse(1)}>Email file (.eml)</button>
      <button type="button" className="quiet" disabled={disabled || busy} onClick={() => load()}>Try a sample email</button>
      <details><summary>Gmail / How to get an .eml file (Guide)</summary>
        <ol><li>Open the client email in Gmail on desktop.</li>
          <li>Click ⋮ (More) in the top-right corner of the message and select Download message.</li>
          <li>Drop the .eml file here. Your browser reads it locally.</li></ol>
        <p>Outlook Web / ⋮ → Download</p><p>Apple Mail / File → Save As → Raw Message Source</p>
      </details></div>}
    {format === 2 && <label>Screenshot language <select disabled={busy} value={ocr} onChange={e => setOcr(e.target.value)}>
      <option value="eng">English (incl. Hinglish)</option><option value="eng+hin">English + Hindi</option>
    </select></label>}
    {format === 3 && <label>Voice language <select disabled={busy} value={voice} onChange={e => setVoice(e.target.value as Language)}>
      {languages.map(l => <option value={l} key={l}>{l === "auto" ? "Auto-detect" : l[0].toUpperCase()+l.slice(1)}</option>)}
    </select></label>}
    {format >= 2 && <button type="button" disabled={disabled || busy} className="quiet" onClick={() => browse(format)}>
      {format === 2 ? "Choose screenshot" : "Choose voice note"}</button>}
    <p role="status">{status}</p>
    {busy && <><progress max={100} value={percent} aria-label="Local processing progress"/>
      <button type="button" className="quiet" onClick={cancel}>Cancel</button></>}
    {error && <p role="alert">{error}</p>}
    {!!messages.length && <div>
      <label>Chat range <select value={slice} onChange={e => select(e.target.value as ChatSlice)}>
        {sliceChoices.map(name => <option key={name}>{name}</option>)}</select></label>
      {part.oversized && <div><p>A single message exceeds 8,000 characters. Its ending will be omitted if you load the beginning.</p>
        <button type="button" disabled={disabled} onClick={() => insert(part.oversized!.slice(0,8000),
          "Loaded only the beginning. Review omitted details before analyzing.")}>Load first 8,000 characters</button></div>}
      {!!part.count && <p>{part.count} messages / {part.text.length} / 8,000 characters{part.limited && " / Limited to the most recent complete messages that fit."}</p>}
      <button className="quiet" type="button" disabled={!part.count || disabled} onClick={() => insert(part.text,"Selected chat loaded locally.")}>Use selected messages</button>
    </div>}
    {long && <div><label>Local preview / {long.length} characters<textarea value={long} onChange={e => preview(e.target.value)}/></label>
      <button type="button" className="quiet" disabled={disabled || long.length > 8000 || !long.trim()} onClick={() => insert(long,"Edited text inserted.")}>Insert edited text</button></div>}
  </div>;
}
