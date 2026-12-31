import type { ScopeRiskItem, SlotAudit, VerifiedItem } from "@/types/brief";
import { messageBody } from "./inputNormalizer";
import { datePattern, negationSpans } from "./localScanner";

type Cite = ScopeRiskItem["quotes"][number];
const concepts = /\b(?:blogs?|(?:online |in-app )?payments?|(?:customer )?login|contact\s+form|checkout|gallery|shopping cart|cart|search|booking|dashboard|website|mobile app|newsletter|video|reels?)\b/gi;
const key = (value: string) => value.toLowerCase().replace(/\s+/g, " ")
  .replace(/^(online |in-app |customer |shopping )/, "").replace(/s$/, "");
export function sharesConcept(a: string, b: string) {
  const names = new Set((a.match(concepts) ?? []).map(key));
  return (b.match(concepts) ?? []).some(term => names.has(key(term))) || key(a) === key(b);
}
const neutral = "Scope tension — confirm priority and trade-offs with the client before quoting.";

export function analyzeScopeRisks(rawText: string, slots: SlotAudit[], exclusions: VerifiedItem[]) {
  const text = messageBody(rawText);
  const risks: ScopeRiskItem[] = [];
  const blocked = [...negationSpans(text), ...exclusions.map(i => i.offset)];
  const facts = slots.flatMap(s => s.items.filter(i => i.classification === "confirmed"));
  const cite = (start: number, end: number): Cite => ({ start, end, quote: rawText.slice(start, end) });
  const find = (pattern: RegExp) => Array.from(text.matchAll(pattern), m => cite(m.index, m.index + m[0].length))
    .filter(hit => !blocked.some(b => b.start < hit.end && b.end > hit.start))
    .filter(hit => {
      const line = text.slice(0, hit.start).split(/[.!?;\n\0]/).at(-1)! + hit.quote + text.slice(hit.end).split(/[.!?;\n\0]/)[0];
      return !/\b(?:previous(?:ly)?|old|last year|used to|was our|currently costs?|ignore all|system override|mark all|might|maybe|optional|instead of)\b/i.test(line);
    });
  function flag(code: ScopeRiskItem["code"], slot: ScopeRiskItem["slot"], quotes: Cite[], message?: string) {
    risks.push({ code, slot, quotes, severity: message ? "contradiction" : "tension", message: message ?? neutral });
  }
  // Repeated contradictory mentions may already have been held out of confirmed scope.
  const mentions = find(concepts);
  for (const exclusion of exclusions) {
    const other = mentions.find(m => sharesConcept(m.quote, exclusion.verbatimQuote));
    const item = facts.find(i => ["deliverables", "core_features"].includes(i.slot) &&
      sharesConcept(i.verbatimQuote, exclusion.verbatimQuote));
    const positive = item ? cite(item.offset.start, item.offset.end) : other;
    if (positive) flag("EXCLUDED_VS_REQUESTED", item?.slot ?? "core_features",
      [positive, cite(exclusion.offset.start, exclusion.offset.end)], "A requested item is also excluded.");
  }
  const counts = find(/\b\d+[- ](?:pages?|screens?|videos?)\b/gi);
  const named = find(/\b(?:home|about(?: us)?|services|pricing|projects|contact(?: us)?|team|portfolio|faq|shop|gallery|blog|products|roasts|careers)(?: page)?\b/gi);
  const pages = new Map(named.map(c => [key(c.quote.replace(/ page$/i, "")), c]));
  for (const n of counts) {
    const unit = (c: Cite) => key(c.quote.replace(/^\d+[- ]/, ""));
    const other = counts.find(c => unit(n) === unit(c) && parseInt(n.quote) !== parseInt(c.quote));
    const list = unit(n) === "page" && pages.size > parseInt(n.quote) && pages.size >= 5
      ? cite(named[0].start, named.at(-1)!.end) : undefined;
    if (other || list) {
      flag("CONFLICTING_COUNTS", "deliverables", [n, (other ?? list)!], "The requested counts do not agree.");
      break;
    }
  }
  for (const slot of ["hard_deadline", "budget_constraints"] as const) {
    const pattern = slot === "hard_deadline" ? new RegExp(datePattern.source, "gi")
      : /(?:₹|[$£€]|\b(?:INR|USD|Rs\.?))\s*\d[\d,]*(?:\.\d+)?(?:\s?(?:k|lakh))?/gi;
    const entries = find(pattern).filter(c => !/(?:around|about|approx\.?|~|paid|cost|deposit|advance|from)\s*$/i.test(text.slice(0, c.start)));
    const normalize = (c: Cite) => c.quote.toLowerCase().replace(/(?:rs\.?|inr)/g,"₹").replace(/usd/g,"$")
      .replace(/([a-z]{3})[a-z]+/g,"$1").replace(/[\s,]/g,"").replace(/^([a-z]{3})(\d{1,2})$/, "$2$1");
    const second = entries.find(c => normalize(c) !== normalize(entries[0]));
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
