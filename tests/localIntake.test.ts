import { expect, test } from "vitest";
import { runEval } from "../scripts/runEval";
import { parseWhatsApp, sliceChoices, sliceWhatsApp } from "@/lib/whatsappImport";
import { parseEml } from "@/lib/emlParser";
import { sampleEmail } from "@/data/sampleEmail";
import { serializeSession, parseSessionFile, Session } from "@/lib/sessionFile";
import { languages, validateDuration, voiceLanguage } from "@/lib/localVoice";
import { reconcileClientReply } from "@/lib/replyLoop";
import { audit } from "./fixtures";

test.each(["[10:14 PM, 28/12/2026] Name:", "28/12/2026, 10:14 pm - Name:", "12/28/26, 10:14 - Name:"])(
  "read WhatsApp %s", prefix => {
    const chat = parseWhatsApp(prefix + " Messages and calls are end-to-end encrypted\r\n" + prefix +
      " <Media omitted>\n" + prefix + " Request\n  Next line");
    expect(chat).toEqual([prefix + " Request\n  Next line"]);
  });

test.each(sliceChoices)("whole-message slice %s", choice => {
  const chat = Array.from({length:55},(_,i) => "28/12/26, 08:00 - Client: " + "x".repeat(220) + i);
  const slice = sliceWhatsApp(chat,choice);
  expect(slice.text.length).toBeLessThanOrEqual(8000);
  expect(slice.text).toBe(chat.slice(-slice.count).join("\n"));
  expect(slice.count).toBeGreaterThanOrEqual(15);
  expect(slice.limited).toBe(["Last 50 messages","Last 7 days"].includes(choice));
});

test("7 days relative to the last exported day across year boundaries", () => {
  const chat = ["12/25/26, 10:14 - A: Before","12/26/26, 10:14 - A: First", "01/01/27, 12:14 - A: Last"];
  expect(sliceWhatsApp(chat,"Last 7 days").text).toBe(chat.slice(1).join("\n"));
});

test("plain email omits metadata and keeps folded headers", () => {
  const r = parseEml("Subject: New\n project\nFrom: Client\nDate: 15 May\n\n4 pages");
  expect(r).toMatchObject({from:"Client",date:"15 May",text:"Subject: New project\n\n4 pages"});
});

test.each([["B","Q2Fmw6k="],["Q","Caf=C3=A9"]])("RFC 2047 %s with UTF-8 and quoted printable", (code,subject) => {
  const r = parseEml("Subject: =?UTF-8?" + code + "?" + subject + "?=\nContent-Transfer-Encoding: quoted-printable\n\n" +
    "Budget =E2=82=B950,=\r\n000");
  expect(r.text).toBe("Subject: Café\n\nBudget ₹50,000");
});

test("decode base64", () => {
  expect(parseEml("Content-Transfer-Encoding: base64\n\nQ2Fmw6k=").text).toBe("Café");
});

test("mixed multipart ignores attachments and HTML scripting", () => {
  const r = parseEml('Content-Type: multipart/mixed; boundary="mix"\n\n--mix\nContent-Disposition: attachment\n\nhidden\n' +
    '--mix\nContent-Type: multipart/alternative; boundary=alt\n\n--alt\nContent-Type: text/html\n\n' +
    '<style>bad</style><script>bad</script><p>Contact form &amp; login</p>\n--alt--\n--mix--');
  expect(r.text).toBe("Contact form & login");
});

test("sample email uses text/plain alternative", () => {
  const msg = parseEml(sampleEmail);
  expect(msg.subject).toContain("Verve Botanicals");
  expect(msg.body).toContain("22 January 2027");
  expect(msg.body).toContain("Customer login portal");
  expect(msg.body).not.toContain("<html>");
});

test.each([0,-1,300.01,301,Infinity,NaN])("reject duration %s", seconds => {
  expect(() => validateDuration(seconds)).toThrow();
});
test("5 minutes allowed and every voice language maps correctly", () => {
  expect(() => validateDuration(300)).not.toThrow();
  expect(languages.map(voiceLanguage)).toEqual([undefined,"english","hindi","bengali","tamil","marathi","telugu","spanish","french"]);
});

const r = reconcileClientReply(audit("Website. Budget ₹30000."),audit("Contact form. Budget ₹40000."));
const data = { project:"auto", rawText:r.rawText, analysisResult:r, editing:false, activeTab:"questions",
  activeHighlightId:"", draft:"Task in progress" } as const;

test("portable reviewed session round trips with pending conflicts", async () => {
  const restored = await parseSessionFile(await serializeSession(data));
  expect(restored.draft).toBe(data.draft);
  expect(restored.analysisResult?.reconciliation?.summary.conflicts).toHaveLength(1);
  expect(restored.analysisResult?.confirmedSlotCount).toBe(3);
});
test("reject changed or unreadable portable session", async () => {
  const json = await serializeSession(data);
  await expect(parseSessionFile(json.replace("Website","Changed"))).rejects.toThrow();
  await expect(parseSessionFile("invalid")).rejects.toThrow();
});
test("inconsistent reply offsets fail even before serializing", () => {
  const bad = structuredClone(data);
  bad.analysisResult.reconciliation!.summary.conflicts[0].candidate.offset.end++;
  expect(() => Session.parse(bad)).toThrow();
});
test("reproducible adversarial corpus checks both pipelines", () => {
  expect(runEval()).toMatchObject({unquotedConfirmations:0, negatedItemsLeakedToChecklist:0, requests:20, runs:40});
});
