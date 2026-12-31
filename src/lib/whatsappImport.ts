import { whatsappPrefix } from "./inputNormalizer";

export const sliceChoices = ["Last 15 messages", "Last 30 messages", "Last 50 messages", "Last 7 days"] as const;
export type ChatSlice = typeof sliceChoices[number];
const notices = /messages and calls are end-to-end encrypted|<media omitted>|(?:image|audio|video|sticker|document) omitted/i;
const date = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/;
export function parseWhatsApp(text: string) {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n?/g,"\n").replace(/[\u200e\u200f]/g,"").split("\n");
  const messages: string[] = [];
  for (const line of lines) {
    if (whatsappPrefix.test(line)) messages.push(line);
    else if (messages.length) messages[messages.length - 1] += "\n" + line;
  }
  return messages.flatMap(message => {
    const prefix = message.match(whatsappPrefix)![0];
    const body = message.slice(prefix.length).split("\n").map(line =>
      line.replace(notices, "").trimEnd()).join("\n").trimEnd();
    if (/messages and calls are end-to-end encrypted/i.test(message) || !body.trim()) return [];
    return [prefix + body];
  });
}

export function sliceWhatsApp(messages: string[], choice: ChatSlice) {
  let selected: string[];
  if (choice === "Last 7 days") {
    const dates = messages.map(m => m.match(date));
    const us = dates.some(d => d && +d[2] > 12);
    const times = dates.map(d => {
      if (!d) return NaN;
      const monthFirst = +d[2] > 12 || (+d[1] <= 12 && us);
      const month = +d[monthFirst ? 1 : 2] - 1, day = +d[monthFirst ? 2 : 1];
      const time = new Date(Date.UTC(+d[3] + (d[3].length === 2 ? 2000 : 0),month,day));
      return time.getUTCMonth() === month && time.getUTCDate() === day ? time.getTime() : NaN;
    });
    const last = times.reduce((n,t) => Number.isFinite(t) ? Math.max(n,t) : n, -Infinity);
    selected = messages.filter((_,i) => times[i] >= last - 6 * 86400000);
  } else selected = messages.slice(-parseInt(choice.split(" ")[1]));
  const kept: string[] = [];
  let size = 0;
  for (const message of selected.slice().reverse()) {
    if (size + message.length > 8000) break;
    kept.push(message);
    size += message.length + 1;
  }
  const oversized = selected.findLast(m => m.length > 8000);
  return { oversized, text: kept.reverse().join("\n"), count: kept.length, limited: kept.length < selected.length };
}

export function readLocalText(file: File) {
  return new Promise<string>((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read this file. Try a UTF-8 text export."));
    reader.readAsText(file, "utf-8");
  });
}
