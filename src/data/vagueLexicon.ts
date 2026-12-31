import lexicon from "../../specs/vague-lexicon.json";
import { SlotKeySchema } from "@/types/brief";

export const vagueLexicon = {
  ...lexicon,
  negationCues: [...lexicon.negationCues, "exclude", "excluded", "out of scope", "omit", "remove",
    "drop", "neither", "nor", "cant", "wont", "doesnt", "didnt", "unnecessary", "not required",
    "not needed", "nahi chahiye", "don't want", "do not want", "not want", "not need",
    "can't", "cannot", "won't", "didn't", "isn't", "aren't", "shouldn't", "mustn't"],
  vagueTerms: [...lexicon.vagueTerms,
    { phrase: "not sure about budget", defaultSlot: "budget_constraints", reason: "Budget is undecided." },
    ...["stunning", "beautiful", "amazing", "attractive", "stylish", "nice"].map(phrase => ({
      phrase, defaultSlot: "deliverables", reason: "Ask for a visual reference or measurable design criteria.",
    })),
  ].map((term) => ({
    ...term,
    defaultSlot: SlotKeySchema.parse(term.defaultSlot),
  })),
} as const;
