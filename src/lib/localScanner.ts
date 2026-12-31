import { vagueLexicon } from "@/data/vagueLexicon";
import type { LlmExtractedItem, SlotKey } from "@/types/brief";
import { messageBody, type NormalizedInput } from "./inputNormalizer";

function phrasePattern(phrases: string[]) {
  const choices = phrases.sort((a, b) => b.length - a.length)
    .map(p => p.replace(/ /g, "\\s+").replace(/'/g, "['’]"));
  return new RegExp("\\b(?:" + choices.join("|") + ")\\b", "gi");
}

const vague = phrasePattern(vagueLexicon.vagueTerms.map(t => t.phrase));
const negative = phrasePattern([...vagueLexicon.negationCues]);

function matches(text: string, regex: RegExp) {
  return Array.from(text.matchAll(regex), m => ({
    phrase: m[0], start: m.index, end: m.index + m[0].length,
  }));
}

export function vagueMatches(text: string) {
  return matches(messageBody(text), vague).map(hit => {
    const key = hit.phrase.toLowerCase().replace(/\s+/g, " ");
    const term = vagueLexicon.vagueTerms.find(t => t.phrase === key)!;
    return { ...hit, slot: term.defaultSlot, reason: term.reason };
  });
}

export function withoutIdioms(text: string) {
  text = text.replace(/\bBina\b/g, (word, index) => {
    const next = text.slice(index + 4);
    return /^\s+[A-Z][a-z]+/.test(next) ||
      /^\s+(?:needs|wants|asked|is|has|said)\b/i.test(next) ||
      /\b(?:for|from|by)\s+$/i.test(text.slice(0,index)) ? " ".repeat(4) : word;
  });
  return text.replace(/\b(?:(?:no|not)\s+later\s+than|zyada\s+mehenga\s+nahi|not\s+(?:only|sure|like\s+any\s+other|much|over-engineered))\b/gi,
    match => " ".repeat(match.length));
}

export function hasNegation(text: string) {
  return withoutIdioms(text).search(negative) >= 0;
}

// Preserve indices when hiding abbreviation periods from clause splitting.
export function clauseText(text: string) {
  return text.replace(/\b(?:i\.e\.|e\.g\.|approx\.|rs\.)|(?<=\d)\.(?=\d)/gi, word => word.replaceAll(".", "·"));
}

export const pivot = /\b(?:but|however|instead)\b|,\s*(?=(?:we|i(?!·)|please|include|add|need|just|also)\b|(?:a |an |the )?[^,;.!?\n]{1,65}\b(?:is|are) (?:essential|required|needed)\b)/i;

export function negationSpans(text: string) {
  const spans: ReturnType<typeof matches> = [];
  const body = messageBody(text);
  const protectedText = clauseText(body);
  function push(start: number, end: number) {
    const raw = text.slice(start, end);
    const phrase = raw.trim();
    if (!phrase) return;
    start += raw.length - raw.trimStart().length;
    spans.push({ start, end: start + phrase.length, phrase });
  }

  let list = false;
  for (const line of protectedText.matchAll(/^[^\n]*/gm)) {
    const value = line[0];
    if (!value.trim() || value.includes("\0")) list = false;
    const content = value.replace(/^[\0\s•*–-]*(?:\d+[.)]\s*)?/, "");
    const base = line.index + value.length - content.length;
    if (/^(?:do not (?:include|add)|don['’]?t include|exclude|excluded|exclusions?|out of scope|omit|not (?:required|needed)|no need for)\s*:?\s*$/i.test(content)) {
      list = true;
      continue;
    }
    if (/^(?:include|in scope|required|requirements|features|deliverables|must have|please|add|we (?:need|want)|budget|deadline|positive)\b|^[^:]{1,50}:/i.test(content)) list = false;
    if (list) {
      const end = content.split(pivot, 1)[0].length;
      push(base, base + end);
      if (end === content.length) continue;
      list = false;
    }

    for (const clause of content.matchAll(/[^.!?;]+/g)) {
      const part = clause[0];
      const start = base + clause.index;
      let cursor = 0;
      for (const boundary of part.matchAll(new RegExp(pivot.source, "gi"))) {
        scanClause(part.slice(cursor, boundary.index), start + cursor);
        cursor = boundary.index + boundary[0].length;
      }
      scanClause(part.slice(cursor), start + cursor);
    }
  }

  function scanClause(clause: string, start: number) {
    const cue = matches(withoutIdioms(clause), negative)[0];
    if (!cue) return;
    if (/^bina$/i.test(cue.phrase)) {
      const tail = clause.slice(cue.end);
      const stop = tail.search(/,|\b(?:ke|wali|wala|aur|and|website|app|site|dashboard)\b/i);
      const end = stop < 0 ? clause.length : cue.end + stop;
      push(start + cue.start, start + end);
      if (stop >= 0) scanClause(clause.slice(end), start + end);
      return;
    }
    const before = clause.slice(0, cue.start);
    const trailing = /\b(?:is|are|be|was|were|should be|must be|will be)\s*$/i.test(before) ||
      /^(?:unnecessary|excluded|out of scope|not required|not needed|nahi chahiye|mat dalna|mat lagana|zaroorat nahi|zarurat nahi|chahiye nahi|isn['’]t|aren['’]t)$/i.test(cue.phrase);
    const comma = before.lastIndexOf(",");
    const priorRequest = comma >= 0 && /\b(?:want|need|include|add|build|please|required|essential)\b/i.test(before.slice(0, comma));
    const subject = trailing ? (priorRequest ? comma + 1 : Math.max(0, before.lastIndexOf("—") + 1)) : cue.start;
    push(start + subject, start + clause.length);
  }
  return spans;
}

export function historicalContext(line: string) {
  return /\b(?:old|existing|previous|previously|prior|used to|last (?:year|month|week)|was our|currently costs?|formerly|already paid|past project|current website|we have a website)\b/i.test(line) ||
    (/\b(?:delivered|completed|built|launched|paid|had|was)\b/i.test(line) &&
      Array.from(line.matchAll(/\b(?:19|20)\d{2}\b/g)).some(m => Number(m[0]) < new Date().getFullYear()));
}

const patterns = vagueLexicon.concreteAnchorPatterns;
const month = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
export const datePattern = new RegExp("\\b(?:" + [
  "\\d{4}-\\d{2}-\\d{2}", "\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}",
  "\\d{1,2}\\s+" + month + "(?:\\s+\\d{4})?", month + "\\s+(?:\\d{4}|\\d{1,2})", "\\d+\\s+(?:days?|weeks?|months?)",
].join("|") + ")\\b", "i");
const anchors: [SlotKey, RegExp][] = [
  ["deliverables", /\b(?:mobile app|web app|dashboard|power bi|figma|reels?|(?:\d+[- ](?:second|minute) )?(?:product launch )?video|brand kit|[0-9]+[- ]videos?|4K|16:9)\b/gi],
  ["core_features", /\b(?:blog(?: section)?|gallery|pricing plans|table booking form|inquiry form|class schedule|attendance check-in|monthly revenue|SKU margins|churn rate|region and date filters|(?:online |in-app )?payments?|login|store locator map)\b/gi],
  ["content_assets_owner", /\b(?:PostgreSQL database|read-only credentials|raw (?:studio )?footage|(?:our (?:clinic manager|studio)|we|i|client|our team) will (?:send|supply|provide|share) [^.!?;\n]{1,90}?(?:photos|copy|images|text|logo|assets|footage))\b/gi],
  ["hosting_handover", /\b(?:(?:deploy|host) (?:to|on) (?:Netlify|Hostinger)|hand over the GitHub repo|transfer source files|(?:Apple Developer|Google Play) accounts?|editable figma link|premiere project files|published to [^.!?;\n]{1,45}workspace)\b/gi],
  ["definition_of_done", /\b(?:\d+ revision rounds?|reconciled totals|mobile-tested)\b/gi],
  ["budget_constraints", new RegExp(patterns.currency, "gi")],
  ["hard_deadline", new RegExp(datePattern.source, "gi")],
  ["deliverables", /\b\d+[ -](?:pages?|screens?|sections?|templates?)\b/gi],
  ["deliverables", /\b(?:website|landing page|redesign|(?:home|services|about|contact|menu|pricing) page)\b/gi],
  ["core_features", /\b(?:(?:contact|appointment inquiry)\s+form|menu display|google maps location|whatsapp order button)\b/gi],
  ["content_assets_owner", /\b(?:we|i|client)\s+(?:will provide|provides?|already have|supply)\s+[^.!?;\n]{0,80}?\b(?:text|copy|photos|images|logo|assets)\b(?:[, &]+(?:and )?(?:text|copy|photos|images|logo|assets)\b)*/gi],
  ["hosting_handover", /\b(?:deploy (?:to|on) vercel|vercel deploy|(?:we|i|client) will handle hosting)\b/gi],
  ["definition_of_done", /\bmobile (?:and|\+) desktop sign[ -]off\b/gi],
];

export function scanLocal(input: NormalizedInput) {
  const text = messageBody(input.rawText);
  const concreteAnchors = anchors.flatMap(([slot, pattern]) =>
    matches(text, pattern).map(hit => ({ ...hit, slot }))
  ).sort((a, b) => a.start - b.start);
  return { concreteAnchors, vagueMatches: vagueMatches(text), negationSpans: negationSpans(text) };
}

export type LocalScanResult = ReturnType<typeof scanLocal>;

export function buildFallbackExtractions(input: NormalizedInput, scan = scanLocal(input)) {
  const extractions: LlmExtractedItem[] = [];
  const seen = new Set<string>();
  function add(slot: SlotKey, classification: LlmExtractedItem["classification"], quote: string, ambiguityReason?: string) {
    if (quote.length < 2 || quote.length > 400) return;
    const key = [slot, classification, quote.toLowerCase().replace(/\s+/g, " ")].join(":");
    if (seen.has(key)) return;
    seen.add(key);
    extractions.push({ slot, classification, claim: quote.slice(0, 280), verbatimQuote: quote, ambiguityReason });
  }
  const positive = (hit: { start: number; end: number }) =>
    !scan.negationSpans.some(s => s.start < hit.end && hit.start < s.end);
  for (const hit of scan.concreteAnchors.filter(positive)) add(hit.slot, "confirmed", hit.phrase);
  for (const span of scan.negationSpans) add("core_features", "excluded", span.phrase);
  for (const hit of scan.vagueMatches.filter(positive)) add(hit.slot, "unclear", hit.phrase, hit.reason);
  return { engineMode: "fallback" as const, fallbackReason: "Local rule scanner", extractions: extractions.slice(0, 40) };
}
