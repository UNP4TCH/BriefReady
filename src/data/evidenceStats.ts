// Observations from the team's Round 1 audit, separate from the deterministic regression corpus.
export const evidenceStats = {
  tests: 337,
  eval: { requests: 20, runs: 40, confirmations: 82, unquotedConfirmations: 0, exclusionChecks: 40,
    negatedItemsLeakedToChecklist: 0, replyChecks: 6, deadlineChecks: 8 },
  roundOne: { vague: "9/10", missingHandover: "10/10", missingSignOff: "10/10", unresolved: "78.6%" },
};
