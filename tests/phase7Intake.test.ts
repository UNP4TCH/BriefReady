import { expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { parseEml } from "@/lib/emlParser";
import { parseWhatsApp, sliceWhatsApp } from "@/lib/whatsappImport";
import { parseSessionFile, serializeSession, Session } from "@/lib/sessionFile";
import { readScreenshot } from "@/lib/localOcr";
import { transcribe } from "@/lib/localVoice";
import { evidenceSegment, overrideItem } from "@/lib/workbench";
import { reconcileClientReply, resolveReplyConflict } from "@/lib/replyLoop";
import { isNegatedQuote } from "@/lib/evidenceGuard";
import { whatsappPrefix } from "@/lib/inputNormalizer";
import { audit } from "./fixtures";
import config from "../next.config";

const html = "Content-Type: text/html\n\nHello";
test.each(["<!--","<script","<style","<script>","<style>"])("linear malformed HTML %s", token => {
  const text = html + token.repeat(10000);
  const start = performance.now();
  const result = parseEml(text);
  const elapsed = performance.now() - start;
  expect(result.text).toBe("Hello");
  expect(elapsed).toBeLessThan(50);
});
test.each(["foo","ab"])("only exact MIME delimiter %s", boundary => {
  const prefix = "Content-Type: multipart/mixed; boundary=" + boundary + "\n\n--" + boundary;
  expect(parseEml(prefix + "bar\nContent-Type: text/plain\n\nwrong\n--" + boundary +
    " \t\nContent-Type: text/plain\n\nright\n--" + boundary + "--").text).toBe("right");
});
test.each(["mixed","related","alternative"])("multipart/%s preserves appropriate inline text", kind => {
  const mail = "Content-Type: multipart/" + kind + "; boundary=foo\n\n--foo\nContent-Type: text/plain\n\nHello" +
    "\n--foo\nContent-Type: text/plain\n\nDo not include login.\n--foo\nContent-Disposition: attachment\n\nhidden\n--foo--";
  expect(parseEml(mail).text).toBe(kind === "alternative" ? "Hello" : "Hello\n\nDo not include login.");
});
test("unsafe code points stay inert and unknown charset falls back to UTF-8", () => {
  expect(parseEml("Subject: =?invalid-charset-xyz?B?SGVsbG8=?=\n" + html +
    "<script>hidden</script><STYLE>bad</STYLE><img onerror=bad()> &#xD800; &#57343; &#x110000; &amp;lt;").text)
    .toBe("Subject: Hello\n\nHello &#xD800; &#57343; &#x110000; &lt;");
});
test("mixed unambiguous dates and media captions", () => {
  const messages = parseWhatsApp("[10:14 PM, 28/12/2026] A: Old\n12/29/26, 10:14 - B: New\n" +
    "12/30/26, 10:14 - C: <Media omitted>\nNo blog\n31/12/2026, 10:14 - D: Latest");
  const slice = sliceWhatsApp(messages,"Last 7 days");
  expect(slice.count).toBe(4);
  expect(slice.text).toContain("No blog");
  expect(slice.text).not.toContain("omitted");
  expect(sliceWhatsApp(["26/12/2026, 10:14 - A: First","12/25/2026, 10:14 - B: Second"],"Last 7 days").count).toBe(2);
});
test("oversized message remains available for explicit truncation", () => {
  const message = "28/12/26, 10:14 - A: " + "x".repeat(8500);
  expect(sliceWhatsApp([message],"Last 15 messages").oversized).toBe(message);
});
const saved = () => {
  const rawText = "Website. Launch soon.";
  return { project:"auto",rawText,analysisResult:audit(rawText),editing:false,activeTab:"audit",
    activeHighlightId:"",draft:"" } as const;
};
test.each(["__proto__","prototype","constructor"])("nested %s rejected before digest", async key => {
  await expect(parseSessionFile('{"data":{"a":[{"'+key+'":true}]}}')).rejects.toThrow("Forbidden key");
});
test("byte and editing limits", async () => {
  await expect(parseSessionFile("₹".repeat(700000))).rejects.toThrow("too large");
  await expect(parseSessionFile("x".repeat(2500000))).rejects.toThrow("too large");
  await expect(serializeSession({...saved(),draft:"a".repeat(2100000)})).rejects.toThrow("too large");
  for (const size of [20001,150000,2500000])
    expect(() => Session.parse({...saved(),editing:true,rawText:"x".repeat(size)})).toThrow();
});
test.each(["count","verdict","offset","duplicate","soon"])("reject forged %s", field => {
  const data = saved(), r = data.analysisResult;
  if (field === "count") r.confirmedSlotCount = 7;
  if (field === "verdict") r.readinessVerdict = "mostly_clear";
  if (field === "offset") r.slots[0].items[0].offset.end = 9999;
  if (field === "duplicate") r.slots[1] = r.slots[0];
  if (field === "soon") {
    r.slots[3].items[0].classification = "confirmed";
    r.slots[3].status = "confirmed";
    r.confirmedSlotCount = 2;
  }
  expect(() => Session.parse(data)).toThrow();
});
test("linked text reconstructed unless explicitly edited", async () => {
  const data = saved(), task = data.analysisResult.deliverablesChecklist[0];
  task.text = "Unverified 90-page site";
  expect((await parseSessionFile(await serializeSession(data))).analysisResult!.deliverablesChecklist[0].text).toBe("Website");
  Object.assign(task,{manuallyEdited:true});
  expect(Session.parse(data).analysisResult!.deliverablesChecklist[0].text).toBe(task.text);
});
test("reject voice size before reading bytes",async () => {
  const arrayBuffer = vi.fn();
  await expect(transcribe({size:25000001,arrayBuffer} as unknown as File,"auto",vi.fn(),new AbortController().signal))
    .rejects.toThrow("25 MB");
  expect(arrayBuffer).not.toHaveBeenCalled();
});
const create = vi.hoisted(() => vi.fn());
vi.mock("tesseract.js", () => ({ createWorker:create }));
test("OCR validates format, size and cancellation before import",async () => {
  const signal = new AbortController().signal;
  const png = new File(["x"],"a.png",{type:"image/png"});
  await expect(readScreenshot(new File([],"bad.png",{type:"text/plain"}),"eng",vi.fn(),signal)).rejects.toThrow("PNG");
  await expect(readScreenshot({name:"a.png",size:11000000} as File,"eng",vi.fn(),signal)).rejects.toThrow("10 MB");
  await expect(readScreenshot(png,"eng",vi.fn(),AbortSignal.abort())).rejects.toThrow();
  expect(create).not.toHaveBeenCalled();
});
test("OCR terminates immediately after aborted startup",async () => {
  const controller = new AbortController(), terminate = vi.fn(), recognize = vi.fn();
  create.mockImplementationOnce(async () => { controller.abort(); return {terminate,recognize}; });
  vi.stubGlobal("location",{origin:"http://localhost"});
  try {
    await expect(readScreenshot(new File([],"a.png"),"eng",vi.fn(),controller.signal)).rejects.toThrow();
    expect(terminate).toHaveBeenCalledOnce();
    expect(recognize).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});
test("clean chat preserves all prefixes", () => {
  const text = "28/12/26, 10:14 - A: hello\n28/12/26, 10:15 - B: there";
  const parts = text.split(new RegExp("(" + whatsappPrefix.source + ")", "gim"));
  expect(parts).toHaveLength(5);
  expect(parts.join("")).toBe(text);
});
test("drawer uses only current segment and preserves original assessment", () => {
  const r = reconcileClientReply(audit("No contact form."),audit("Contact form."));
  const accepted = resolveReplyConflict(r,r.reconciliation!.summary.conflicts[0].candidate.id,true);
  const item = accepted.slots[1].items[0];
  expect(isNegatedQuote(evidenceSegment(accepted,item.offset.start),item.claim)).toBe(false);
  const raw = audit("Budget around ₹40000.");
  expect(overrideItem(raw,raw.slots[4].items[0].id,"confirmed").slots[4].items[0].guardNote).toBeTruthy();
});
const source = (file: string) => readFileSync(file,"utf8");
test("native dialog, override label, safe controls and explicit truncation", () => {
  expect(source("src/components/PrivacyModal.tsx")).not.toMatch(/role="dialog"|aria-modal/);
  expect(source("src/components/AuditTab.tsx")).toContain("Original guard assessment (overridden)");
  expect(source("src/components/ReplyLoopPanel.tsx")).not.toMatch(/<button (?!type="button")/);
  expect(source("src/components/LocalIntakeHub.tsx")).toContain("Load first 8,000 characters");
  const questions = source("src/components/QuestionsTab.tsx");
  expect(questions).toContain("Resolved by reply (");
  expect(questions.indexOf("<h2>Client Questions")).toBeGreaterThan(0);
  expect(questions.indexOf("<h2>Client Questions")).toBeLessThan(questions.indexOf("<ReplyLoopPanel"));
});
test("portable dependencies, offset bounds, restricted model hosts",async () => {
  const pkg = JSON.parse(source("package.json"));
  for (const lang of ["eng","hin"]) expect(pkg.dependencies["@tesseract.js-data/" + lang]).toBeTruthy();
  const engine = source("scripts/prepare-engines.mjs");
  expect(engine.indexOf("configEnd > dictionary.length")).toBeGreaterThan(0);
  expect(engine.indexOf("configEnd > dictionary.length")).toBeLessThan(engine.indexOf("dictionary.subarray"));
  const headers = await config.headers!();
  const policy = headers[0].headers.find(h => h.key === "Content-Security-Policy")!.value;
  expect(policy).not.toMatch(/jsdelivr|\*|'unsafe-eval'/);
  expect(policy).toContain("https://us.aws.cdn.hf.co");
});
