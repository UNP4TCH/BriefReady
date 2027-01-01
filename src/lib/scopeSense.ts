import type { ScopeRiskItem, SlotAudit, VerifiedItem } from "@/types/brief";
import { messageBody, normalizeInput } from "./inputNormalizer";
import { datePattern, historicalContext, scanLocal } from "./localScanner";

type Cite = ScopeRiskItem["quotes"][number];
const concepts = /\b(?:blogs?|(?:online |in-app )?payments?|(?:customer )?login|contact\s+form|checkout|gallery|shopping cart|cart|search|booking|dashboard|website|mobile app|newsletter|video|reels?)\b/gi;
const key = (value: string) => value.toLowerCase().replace(/\s+/g, " ")
  .replace(/^(online |in-app |customer |shopping )/, "").replace(/s$/, "");
function phrase(value: string) {
  return (value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(t => !/^(?:no|not|do|don|t|need|needs|include|add|want|without|exclude|excluded|out|of|scope|mat|dalna|lagana|ki|zaroorat|zarurat|nahi|chahiye|bina|the|a|an|for|is|are|required|needed|please|actually|we|i|with|and)$/.test(t))
    .join(" ");
}

export function sharesConcept(a: string, b: string) {
  const names = new Set((a.match(concepts) ?? []).map(key));
  if ((b.match(concepts) ?? []).some(term => names.has(key(term)))) return true;
  const x = phrase(a), y = phrase(b);
  return !!x && !!y && ((" " + x + " ").includes(" " + y + " ") || (" " + y + " ").includes(" " + x + " "));
}
export const conflictReason = "Conflicting statements detected by ScopeSense. Confirm which applies.";
const neutral = "Scope tension — confirm priority and trade-offs with the client before quoting.";

export function analyzeScopeRisks(rawText: string, slots: SlotAudit[], exclusions: VerifiedItem[], reconciled = false) {
  const text = messageBody(rawText);
  const risks: ScopeRiskItem[] = [];
  const scan = scanLocal(normalizeInput(rawText));
  const evidence = slots.flatMap(s => s.items);
  const blocked = [...scan.negationSpans, ...exclusions.map(i => i.offset)];
  // Rebuilds must retain the evidence behind a held confirmation.
  const facts = evidence.filter(i => i.classification === "confirmed" ||
    (!i.manuallyEdited && i.ambiguityReason === conflictReason));
  const cite = (start: number, end: number): Cite => ({ start, end, quote: rawText.slice(start, end) });
  const find = (pattern: RegExp, activeOnly = false) => Array.from(text.matchAll(pattern), m => cite(m.index, m.index + m[0].length))
    .filter(hit => !activeOnly || !reconciled || evidence.some(i => i.offset.start < hit.end && hit.start < i.offset.end))
    .filter(hit => !blocked.some(b => b.start < hit.end && b.end > hit.start))
    .filter(hit => {
      const line = text.slice(0, hit.start).split(/[.!?;\n\0]/).at(-1)! + hit.quote + text.slice(hit.end).split(/[.!?;\n\0]/)[0];
      return !historicalContext(line) && !/\b(?:previous(?:ly)?|old|last year|used to|was our|currently costs?|ignore all|system override|mark all|might|maybe|optional|instead of)\b/i.test(line);
    });
  function flag(code: ScopeRiskItem["code"], slot: ScopeRiskItem["slot"], quotes: Cite[], message?: string) {
    risks.push({ code, slot, quotes, severity: message ? "contradiction" : "tension", message: message ?? neutral });
  }
  // Repeated contradictory mentions may already have been held out of confirmed scope.
  const mentions = [...find(concepts), ...scan.concreteAnchors
    .filter(h => !blocked.some(b => b.start < h.end && h.start < b.end))
    .map(h => cite(h.start, h.end))];
  for (const exclusion of exclusions) {
    const other = mentions.find(m => {
      // Preserve contradictions within one message without re-opening resolved replies.
      const between = rawText.slice(Math.min(m.start, exclusion.offset.start), Math.max(m.start, exclusion.offset.start));
      return !between.includes("\n\n── Client reply ──\n") && sharesConcept(m.quote, exclusion.verbatimQuote);
    });
    const item = facts.find(i => sharesConcept(i.verbatimQuote, exclusion.verbatimQuote) ||
      (i.slot === "budget_constraints" && /\bbudget\b/i.test(exclusion.verbatimQuote)));
    const positive = item ? cite(item.offset.start, item.offset.end) : other;
    if (positive) {
      const topic = positive.quote.trim().replace(/\s+/g, " ").slice(0, 36);
      const lead = topic ? topic[0].toUpperCase() + topic.slice(1) : "Requested item";
      const relation = positive.end <= exclusion.offset.start
        ? "requested, then excluded"
        : "both requested and excluded";
      flag("EXCLUDED_VS_REQUESTED", item?.slot ?? "core_features",
        [positive, cite(exclusion.offset.start, exclusion.offset.end)],
        `${lead}: ${relation}. Don’t include this in the quote until confirmed.`);
    }
  }
  const counts = find(/\b\d+[- ](?:pages?|screens?|videos?)\b/gi, true);
  const named = find(/\b(?:home|about(?: us)?|services|pricing|projects|contact(?: us)?|team|portfolio|faq|shop|gallery|blog|products|roasts|careers)(?: page)?\b/gi);
  const lists: Cite[][] = [];
  for (const page of named) {
    const group = lists.at(-1);
    const gap = group && text.slice(group.at(-1)!.end, page.start);
    const explicit = group && /(?:pages\s*:|including|\()\s*$/i.test(text.slice(0,group[0].start));
    if (group && (/^\s*(?:[,/&|•]|\band\b|\n)\s*(?:and\s+)?$/i.test(gap!) ||
      (explicit && /^\s+$/.test(gap!)))) group.push(page);
    else lists.push([page]);
  }
  for (const n of counts) {
    const unit = (c: Cite) => key(c.quote.replace(/^\d+[- ]/, ""));
    const other = counts.find(c => unit(n) === unit(c) && parseInt(n.quote) !== parseInt(c.quote));
    const group = unit(n) === "page" && lists.find(list =>
      new Set(list.map(c => key(c.quote.replace(/ page$/i, "")))).size > parseInt(n.quote) && list.length >= 2);
    const list = group ? cite(group[0].start, group.at(-1)!.end) : undefined;
    if (other || list) {
      flag("CONFLICTING_COUNTS", "deliverables", [n, (other ?? list)!], "The requested counts do not agree.");
      break;
    }
  }
  for (const slot of ["hard_deadline", "budget_constraints"] as const) {
    const pattern = slot === "hard_deadline" ? new RegExp(datePattern.source, "gi")
      : /(?:₹|[$£€]|\b(?:INR|USD|Rs\.?))\s*\d[\d,]*(?:\.\d+)?(?:\s?(?:k|lakh))?/gi;
    const entries = find(pattern, true).filter(c => !/(?:around|about|approx\.?|~|paid|cost|deposit|advance|from)\s*$/i.test(text.slice(0, c.start)));
    const normalize = (c: Cite) => c.quote.toLowerCase().replace(/(?:rs\.?|inr)/g,"₹").replace(/usd/g,"$")
      .replace(/([a-z]{3})[a-z]+/g,"$1").replace(/[\s,]/g,"").replace(/^([a-z]{3})(\d{1,2})$/, "$2$1");
    const milestone = (c: Cite) => text.slice(0,c.start).split(/[.!?;\n,]|\band\b/i).at(-1)!
      .match(/\b(?:phase\s*\d+|design|prototype|beta|final launch|launch|handover|delivery|testing)\b/i)?.[0].toLowerCase();
    const second = entries.find(c => {
      const first = entries[0];
      if (normalize(c) === normalize(first)) return false;
      const duration = /\b(?:days?|weeks?|months?)$/i;
      if (duration.test(c.quote) !== duration.test(first.quote)) return false;
      const a = milestone(first), b = milestone(c);
      return !a || !b || a === b;
    });
    if (second) flag("CONFLICTING_DATES_OR_BUDGETS", slot, [entries[0], second],
      slot === "hard_deadline" ? "Different target dates need review." : "Different budget figures need review.");
  }
  const urgent = find(/\b(?:asap|quickly|jaldi|[23] days|this week|kal tak)\b/gi)[0];
  const outputs = facts.filter(i => ["deliverables","core_features"].includes(i.slot));
  if (urgent && (new Set(outputs.map(i => key(i.verbatimQuote))).size >= 4 ||
    outputs.some(i => /\b(?:[4-9]|\d{2,})[- ](?:pages?|screens?|videos?)\b/i.test(i.verbatimQuote)))) {
    flag("URGENT_TIMELINE_BROAD_SCOPE", "hard_deadline", [urgent, ...outputs.slice(0,4).map(i => cite(i.offset.start,i.offset.end))]);
  }
  const ambition = find(/\b(?:very different|captivating|not like any other|premium|world class|ekdum modern)\b/gi)[0];
  const cost = find(/\b(?:affordable|reasonable budget|sasta|kam budget)\b/gi)[0];
  if (ambition && (cost || slots.filter(s => ["content_assets_owner","budget_constraints"].includes(s.slot)).every(s => s.status === "missing")))
    flag("AMBITION_WITHOUT_ANCHORS", "budget_constraints", cost ? [ambition, cost] : [ambition]);
  return risks;
}
