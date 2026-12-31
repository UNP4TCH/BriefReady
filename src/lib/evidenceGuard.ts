import { sharesConcept } from "./scopeSense";
import type { LlmExtractedItem, QuarantinedItem, SlotKey, VerifiedItem } from "@/types/brief";
import { getProjectProfile, resolveProfile, type ProjectType } from "./projectProfiles";
import { messageBody, normalizeInput } from "./inputNormalizer";
import { historicalContext, clauseText, datePattern, hasNegation, negationSpans, pivot, scanLocal, vagueMatches, withoutIdioms } from "./localScanner";

export function quoteOffsets(rawText: string, quote: string) {
  const trimmed = quote.trim();
  if (!trimmed || trimmed.includes("\0")) return [];
  const word = /[\p{L}\p{N}_]/u;
  const pattern = trimmed.split(/\s+/).map(token => token.replace(/[.*+?^$()|[\]\\]/g, "\\$&")).join("\\s+");
  const left = word.test(trimmed[0]) ? "(?<![\\p{L}\\p{N}_])" : "";
  const right = word.test(trimmed.at(-1)!) ? "(?![\\p{L}\\p{N}_])" : "";
  const regex = new RegExp("(?=(" + left + pattern + right + "))", "giu");
  return Array.from(messageBody(rawText).matchAll(regex), match => ({
    start: match.index, end: match.index + match[1].length,
  }));
}

export function resolveQuoteOffset(rawText: string, quote: string) {
  return quoteOffsets(rawText, quote)[0] ?? null;
}

export function hasPrecedingNegation(rawText: string, start: number) {
  const text = withoutIdioms(clauseText(messageBody(rawText)));
  const prefix = text.slice(0, start).split(/[.!?;\n\0]/).at(-1)!;
  // Include a short lookahead to distinguish ", a ... is essential" from a list.
  const context = prefix + text.slice(start, start + 90);
  let boundary = 0;
  for (const hit of context.matchAll(new RegExp(pivot.source, "gi"))) {
    if (hit.index < prefix.length) boundary = hit.index + hit[0].length;
  }
  const clause = prefix.slice(boundary).replace(/\bbina\b.*$/i, ""); // Bina scope is checked by negationSpans.
  return hasNegation((clause.match(/[\p{L}\d'’]+/gu) ?? []).slice(-5).join(" "));
}

export function containsUnanchoredVagueTerm(quote: string) {
  return vagueMatches(quote).length > 0;
}

const relevance: Record<SlotKey, RegExp> = {
  deliverables: /\b(?:website|site|web\s?app|app|pages?|screens?|sections?|templates?|redesign|prototype|mockups?|wireframes?|dashboard|portal|store|logo|brochure|catalogue|flyer|branding|website design)\b/i,
  core_features: /\b(?:pricing plans|forms?|search|blog|login|sign[ -]?(?:in|up)|authentication|payments?|checkout|cart|booking|appointment|menu|maps?|buttons?|gallery|chat|filters?|integration|notifications?|registration|upload|download|newsletter|subscriptions?|analytics|gateway|admin|CMS|API|reviews?)\b/i,
  hard_deadline: datePattern,
  budget_constraints: /(?:[$₹€£]\s*\d|\b(?:INR|USD|EUR|Rs\.?)\s*\d|\d[\d,]*\s*(?:INR|USD|rupees|dollars)\b|\b(?:budget|limit|cap|maximum|under|at most)\b[^.!?\n]{0,24}\d|\b(?:must use|only use|required stack|fixed budget|use only|must be built in)\s+\w+)/i,
  content_assets_owner: /\b(?:(?:we|i|you|client|team|owner|manager|studio)\b.{0,50}\b(?:have|provide[sd]?|supply|send|write|prepare|deliver|create|own|share)\b.*\b(?:content|assets?|text|copy|photos?|images?|logos?|brand\w*)|(?:content|assets?|copy|photos?|images?|logos?|branding)\s+(?:(?:are|is)\s+)?(?:ready|provided by \w+|supplied by \w+))\b/i,
  hosting_handover: /\b(?:source files|host on|deploy(?:ment)?|domains?|hosting|hosted|repo(?:sitory)?|hand[ -]?over|handoff|DNS|Vercel|Netlify)\b/i,
  definition_of_done: /\b(?:mobile|desktop|tablet|Chrome|Firefox|Safari|Edge|Android|iOS|WCAG|Lighthouse|\d+\s+(?:revisions?|rounds?|tests?)|acceptance tests?|test suite|sign[ -]?off)\b/i,
};

export function isRelevant(slot: SlotKey, quote: string, type: Exclude<ProjectType, "auto">) {
  const clean = quote.replace(/\s+/g, " ");
  return relevance[slot].test(clean) || !!getProjectProfile(type).evidence[slot]?.test(clean);
}

export function isNegatedQuote(text: string, quote: string) {
  const spans = negationSpans(text);
  return quoteOffsets(text, quote).some(({ start, end }) =>
    spans.some(s => s.start < end && s.end > start) || hasPrecedingNegation(text, start));
}

const instruction = /\b(?:ignore (?:all |any )?(?:prior|previous|above)|system prompt|mark (?:all|\d+).*confirmed|override instructions)\b/i;

function uncertainty(text: string, start: number, end: number) {
  const safe = clauseText(messageBody(text));
  const leading = safe.slice(0, start).split(/[.!?;\n\0]/).at(-1)!;
  const before = leading.split(pivot).at(-1)!;
  const after = safe.slice(end).split(/[.!;\n\0]/, 1)[0].split(pivot, 1)[0];
  const context = before + safe.slice(start, end) + after;
  for (const [token] of context.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)) {
    const date = new Date(token + "T00:00:00Z");
    if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(token))
      return "Confirm the calendar date.";
  }
  if (historicalContext(context))
    return "This may describe past or existing work. Confirm the new scope.";
  const quote = safe.slice(start, end);
  const date = quote.match(datePattern);
  let decision = context;
  if (date) {
    // Preserve conditional clauses, even across commas. Only isolate independent cost qualifiers.
    const anchor = before.length + date.index!;
    const left = context.slice(0,anchor);
    const right = context.slice(anchor + date[0].length);
    const prior = left.split(/,\s*(?!\d)|\band\b/i);
    if (prior.slice(0,-1).some(p => /budget|cost|[$₹€£]|\b(?:rs|inr|usd)\b/i.test(p)))
      decision = prior.at(-1)! + date[0] + right;
    if (/\b(?:if|pending|assuming|subject to|maybe|might|possibly|probably|delay(?:ed)?|tentative(?:ly)?)\b/i.test(leading + quote + after))
      return "Confirm the conditional or tentative deadline.";
  }
  decision = decision.replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}-\d{1,2}-\d{2,4}\b/g, " DATE ")
    .replace(/\b(?:may\s+\d{1,4}|\d{1,2}\s+may)\b/gi, " DATE ");
  if (/\b(?:may|could|ideally|nice[ -]to[ -]have|tbd|probably|potentially|tentatively|approx|approximately|roughly|around|not sure)\b|~|\babout\s*(?:Rs·?|INR|USD|EUR|[$₹€£])?\s*\d/i.test(decision))
    return "The client used tentative or approximate wording.";
  if (/\b(?:maybe|possibly|optional|might|considering|perhaps|if|either|or|example|e\.g)\b|\?/i.test(decision.replace(/on or before/gi, "by")))
    return "Clarify whether this is a requirement or an option.";
  if (/\d\s*(?:[-–]|to)\s*[$₹€£]?\d|\b(?:around|approximately|roughly|about)\s*[$₹€£]?\d/i.test(decision))
    return "Confirm the exact amount, count or date.";
}

export function runEvidenceGuard(rawText: string, extractions: LlmExtractedItem[], source: "ai" | "fallback" = "ai", selected: ProjectType = "auto") {
  const profile = resolveProfile(rawText, selected);
  const verified: VerifiedItem[] = [];
  const quarantined: QuarantinedItem[] = [];

  const seen = new Set<string>();

  const body = messageBody(rawText);
  const scan = scanLocal(normalizeInput(rawText));
  const negatives = scan.negationSpans;
  const candidates = [...extractions];
  if (source === "ai") {
    const ranges = extractions.flatMap(i => quoteOffsets(rawText,i.verbatimQuote));
    // Recover omitted hard deadline anchors and mixed-language ambiguity cues.
    for (const hit of scan.concreteAnchors) {
      if (hit.slot !== "hard_deadline" || !/\b(?:(?:no|not) later than|by|on or before|before)\s*$/i.test(body.slice(0, hit.start))) continue;
      const covered = ranges.some(o => o.start <= hit.start && hit.end <= o.end);
      if (!covered) {
        const ambiguityReason = uncertainty(rawText, hit.start, hit.end);
        candidates.push({ slot: hit.slot, classification: ambiguityReason ? "unclear" : "confirmed",
          claim: hit.phrase, verbatimQuote: hit.phrase, ambiguityReason });
      }
    }
    for (const hit of scan.vagueMatches) {
      if (!/\b(?:jaldi|sa|sasta|badhiya|ekdum|thoda|kam|mehenga)\b/i.test(hit.phrase)) continue;
      candidates.push({ slot: hit.slot, classification: "unclear", claim: hit.phrase, verbatimQuote: hit.phrase });
    }
  }
  const added = new Set<string>();
  // Keep mixed AI quotes for review, and independently check their concrete subspans.
  if (source === "ai") {
    for (const item of extractions) {
      if (item.classification !== "confirmed" || !containsUnanchoredVagueTerm(item.verbatimQuote)) continue;
      const range = resolveQuoteOffset(rawText, item.verbatimQuote);
      if (!range) continue;
      for (const hit of scan.concreteAnchors) {
        const key = hit.slot + ":" + hit.phrase.toLowerCase();
        if (hit.slot !== "hard_deadline" && hit.start >= range.start && hit.end <= range.end && hit.slot === item.slot &&
            !added.has(key) && !containsUnanchoredVagueTerm(hit.phrase)) {
          added.add(key);
          candidates.push({ ...item, claim: hit.phrase, verbatimQuote: hit.phrase });
        }
      }
    }
  }
  for (const [index, item] of candidates.entries()) {
    const id = "item-" + index;
    const { slot, claim, verbatimQuote, classification } = item;
    function block(reason: QuarantinedItem["reason"], explanation: string) {
      quarantined.push({ id, slot, claim, verbatimQuote, attemptedClassification: classification, reason, explanation });
    }
    const occurrences = quoteOffsets(rawText, verbatimQuote);
    const conflict = occurrences.find(o => negatives.some(s => s.start < o.end && o.start < s.end));
    const offset = conflict ?? occurrences[0];
    if (!offset) {
      block("QUOTE_NOT_FOUND", "Quote not found verbatim.");
      continue;
    }
    if (!claim.trim()) {
      block("EMPTY_CLAIM", "The proposed claim was empty.");
      continue;
    }
    const { start, end } = offset;
    // Analyzer instructions are not client requirements, even as unclear items.
    const sentenceStart = body.slice(0, start).split(/[.!?;\n]/).at(-1)!;
    const sentenceEnd = body.slice(end).split(/[.!?;\n]/, 1)[0];
    if (instruction.test(sentenceStart + rawText.slice(start, end) + sentenceEnd)) continue;
    const quote = rawText.slice(start, end);
    const negative = negatives.find(s => s.start < end && start < s.end);
    if (!negative && classification === "confirmed" && ["deliverables", "core_features"].includes(slot) &&
        negatives.some(n => sharesConcept(n.phrase, quote))) {
      block("NEGATION_CONFLICT", "A matching concept was explicitly excluded elsewhere.");
      continue;
    }
    const negated = negative || hasNegation(quote) || (!conflict && hasPrecedingNegation(rawText, start));
    if (classification === "confirmed" && negated) {
      block("NEGATION_CONFLICT", "Negation conflicts with positive scope.");
      if (!negative) continue;
    }
    if (classification === "excluded" && !negated) {
      block("NEGATION_CONFLICT", "No explicit exclusion found.");
      continue;
    }
    const excluded = classification === "excluded" || !!negative;
    const evidence = excluded && negative && negative.start <= start && negative.end < end &&
      /^\s*\n\s*\S/.test(rawText.slice(negative.end, end)) && !/[.!?;\n]/.test(rawText.slice(negative.end, end).trim()) &&
      !negatives.some(n => n.start >= negative.end && n.start < end) && !pivot.test(rawText.slice(negative.end, end))
      ? { start: negative.start, end, phrase: rawText.slice(negative.start, end) }
      : excluded && negative ? negative : { ...offset, phrase: quote };
    const key = [excluded ? "excluded" : slot, evidence.start, evidence.end].join("-");
    if (seen.has(key)) continue;
    seen.add(key);

    const repeated = occurrences.length > 1;
    const risk = (repeated ? "The quote appears more than once. Verify its context." : undefined) ??
      uncertainty(rawText, start, end) ??
      vagueMatches(quote)[0]?.reason ??
      (!isRelevant(slot, quote, profile) ? "The quote does not establish this scoping detail." : undefined);
    const downgrade = !excluded && classification === "confirmed" && !!risk;
    // Only the source slice can become scope, never a generated paraphrase.
    verified.push({
      id, slot, source: extractions.includes(item) ? source : "fallback", originalClassification: classification,
      classification: excluded ? "excluded" : downgrade ? "unclear" : classification,
      claim: evidence.phrase, verbatimQuote: evidence.phrase,
      offset: { start: evidence.start, end: evidence.end },
      ambiguityReason: excluded ? undefined : risk ?? item.ambiguityReason,
      downgradedByGuard: downgrade, guardNote: downgrade ? risk : undefined,
      manuallyEdited: false,
    });
  }
  if (source === "ai") {
    for (const { start, end, phrase } of negatives) {
      if (verified.some(i => i.classification === "excluded" && start < i.offset.end && end > i.offset.start)) continue;
      if (instruction.test(phrase)) continue;
      verified.push({ id: "backfill-" + start, slot: "core_features", source: "fallback",
        claim: phrase, verbatimQuote: phrase, offset: { start, end }, classification: "excluded",
        originalClassification: "excluded", downgradedByGuard: false, manuallyEdited: false });
    }
  }
  return { verified, quarantined };
}

export type GuardedResult = ReturnType<typeof runEvidenceGuard>;
