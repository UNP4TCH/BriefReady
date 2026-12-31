import { z } from "zod";

export const SEVEN_SLOTS = [
  "deliverables",
  "core_features",
  "content_assets_owner",
  "hard_deadline",
  "budget_constraints",
  "hosting_handover",
  "definition_of_done",
] as const;

export type SlotKey = (typeof SEVEN_SLOTS)[number];

export const SLOT_META: Record<
  SlotKey,
  { label: string; shortLabel: string; description: string; order: number }
> = {
  deliverables: {
    label: "Deliverables",
    shortLabel: "Deliverables",
    description: "Concrete artifacts or pages that must be produced.",
    order: 1,
  },
  core_features: {
    label: "Core Features",
    shortLabel: "Features",
    description: "Explicit functionality, integrations, or user flows required.",
    order: 2,
  },
  content_assets_owner: {
    label: "Content & Assets Owner",
    shortLabel: "Content Owner",
    description: "Who supplies copy, images, logos, and brand assets.",
    order: 3,
  },
  hard_deadline: {
    label: "Hard Deadline",
    shortLabel: "Deadline",
    description: "Specific delivery date, milestone, or fixed timeframe.",
    order: 4,
  },
  budget_constraints: {
    label: "Budget & Constraints",
    shortLabel: "Budget",
    description: "Stated financial limit, technical constraints, or boundaries.",
    order: 5,
  },
  hosting_handover: {
    label: "Hosting & Handover",
    shortLabel: "Hosting",
    description: "Who handles domain, hosting, deployment, and handover access.",
    order: 6,
  },
  definition_of_done: {
    label: "Definition of Done",
    shortLabel: "Definition of Done",
    description: "Objective completion criteria, testing targets, or revision caps.",
    order: 7,
  },
};

export const ClassificationSchema = z.enum([
  "confirmed",
  "unclear",
  "missing",
  "excluded",
]);
export type Classification = z.infer<typeof ClassificationSchema>;

export const LlmExtractionClassificationSchema = z.enum([
  "confirmed",
  "unclear",
  "excluded",
]);

export const SlotKeySchema = z.enum(SEVEN_SLOTS);

export const LlmExtractedItemSchema = z.object({
  slot: SlotKeySchema,
  classification: LlmExtractionClassificationSchema,
  claim: z.string().min(2).max(280),
  verbatimQuote: z.string().min(1).max(400),
  ambiguityReason: z.string().max(280).optional(),
});
export type LlmExtractedItem = z.infer<typeof LlmExtractedItemSchema>;

export const LlmSuggestedQuestionSchema = z.object({
  slot: SlotKeySchema,
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  question: z.string().min(8).max(300),
  quotedPhrase: z.string().max(120).optional(),
  options: z.array(z.string().min(1).max(100)).max(4).optional(),
});
export type LlmSuggestedQuestion = z.infer<typeof LlmSuggestedQuestionSchema>;

export const LlmExtractionResponseSchema = z.object({
  suggestedTitle: z.string().max(120).optional(),
  extractions: z.array(LlmExtractedItemSchema).max(40),
  suggestedQuestions: z.array(LlmSuggestedQuestionSchema).max(12).optional().default([]),
});
export type LlmExtractionResponse = z.infer<typeof LlmExtractionResponseSchema>;

export const QuarantineReasonSchema = z.enum([
  "QUOTE_NOT_FOUND",
  "NEGATION_CONFLICT",
  "EMPTY_CLAIM",
]);
export type QuarantineReason = z.infer<typeof QuarantineReasonSchema>;

export const QuoteOffsetSchema = z.object({
  start: z.number().int().nonnegative(),
  end: z.number().int().positive(),
});
export type QuoteOffset = z.infer<typeof QuoteOffsetSchema>;

export const VerifiedItemSchema = z.object({
  id: z.string(),
  slot: SlotKeySchema,
  classification: ClassificationSchema,
  originalClassification: ClassificationSchema,
  claim: z.string(),
  verbatimQuote: z.string(),
  offset: QuoteOffsetSchema,
  ambiguityReason: z.string().optional(),
  downgradedByGuard: z.boolean().default(false),
  guardNote: z.string().optional(),
  manuallyEdited: z.boolean().default(false),
  source: z.enum(["ai", "fallback", "manual"]),
});
export type VerifiedItem = z.infer<typeof VerifiedItemSchema>;

export const QuarantinedItemSchema = z.object({
  id: z.string(),
  slot: SlotKeySchema,
  attemptedClassification: LlmExtractionClassificationSchema,
  claim: z.string(),
  verbatimQuote: z.string(),
  reason: QuarantineReasonSchema,
  explanation: z.string(),
});
export type QuarantinedItem = z.infer<typeof QuarantinedItemSchema>;

export const SlotAuditSchema = z.object({
  slot: SlotKeySchema,
  label: z.string(),
  status: z.enum(["confirmed", "unclear", "missing"]),
  items: z.array(VerifiedItemSchema),
  missingReason: z.string().optional(),
});
export type SlotAudit = z.infer<typeof SlotAuditSchema>;

export const DeliverableChecklistItemSchema = z.object({
  id: z.string(),
  text: z.string(),
  checked: z.boolean().default(false),
  linkedItemId: z.string().optional(),
  manuallyAdded: z.boolean().default(false),
});
export type DeliverableChecklistItem = z.infer<typeof DeliverableChecklistItemSchema>;

export const BriefFieldSchema = z.object({
  source: z.literal("reply").optional(),
  slot: SlotKeySchema,
  label: z.string(),
  value: z.string(),
  isToBeConfirmed: z.boolean(),
  unclearNote: z.string().optional(),
  manuallyEdited: z.boolean().default(false),
});
export type BriefField = z.infer<typeof BriefFieldSchema>;

export const ClientQuestionSchema = z.object({
  resolvedByReply: z.boolean().optional(),
  id: z.string(),
  slot: SlotKeySchema,
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  priorityLabel: z.enum(["Scope Blocker", "Vague Term", "Handover & Sign Off"]),
  question: z.string(),
  quotedPhrase: z.string().optional(),
  options: z.array(z.string()).default([]),
  included: z.boolean().default(true),
  manuallyEdited: z.boolean().default(false),
});
export type ClientQuestion = z.infer<typeof ClientQuestionSchema>;

export const ProjectTypeSchema = z.enum(["auto", "website", "mobile_app", "web_app", "dashboard_data", "video_design", "other"]);
export type ProjectType = z.infer<typeof ProjectTypeSchema>;
export const ScopeRiskSchema = z.object({
  code: z.enum(["EXCLUDED_VS_REQUESTED", "CONFLICTING_COUNTS", "CONFLICTING_DATES_OR_BUDGETS",
    "URGENT_TIMELINE_BROAD_SCOPE", "AMBITION_WITHOUT_ANCHORS"]),
  severity: z.enum(["contradiction", "tension"]),
  slot: SlotKeySchema,
  message: z.string(),
  quotes: z.array(QuoteOffsetSchema.extend({ quote: z.string() })).min(1),
});
export type ScopeRiskItem = z.infer<typeof ScopeRiskSchema>;

export const AnalysisResultSchema = z.object({
  requestId: z.string(),
  analyzedAt: z.string(),
  rawText: z.string(),
  engineMode: z.enum(["ai", "fallback"]),
  fallbackReason: z.string().optional(),
  projectTitle: z.string(),
  confirmedSlotCount: z.number().int().min(0).max(7),
  readinessVerdict: z.enum([
    "not_ready",
    "partially_scoped",
    "mostly_clear",
  ]),
  readinessMessage: z.string(),
  slots: z.array(SlotAuditSchema).length(7),
  exclusions: z.array(VerifiedItemSchema),
  quarantined: z.array(QuarantinedItemSchema),
  briefFields: z.array(BriefFieldSchema).length(7),
  deliverablesChecklist: z.array(DeliverableChecklistItemSchema),
  questions: z.array(ClientQuestionSchema),
  scopeRisks: z.array(ScopeRiskSchema).default([]),
  meta: z.object({
    selectedProjectType: ProjectTypeSchema.default("auto"),
    resolvedProjectType: ProjectTypeSchema.exclude(["auto"]).default("other"),
    replyStarts: z.array(z.number().int().positive()).optional(),
    charCount: z.number().int().nonnegative(),
    vagueTermsDetected: z.number().int().nonnegative(),
    hasWhatsAppFormatting: z.boolean(),
    latencyMs: z.number().nonnegative(),
  }),
});
export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

export const AnalyzeRequestSchema = z.object({
  selectedProjectType: ProjectTypeSchema.optional(),
  rawText: z
    .string()
    .transform((s) => s.replace(/\r\n/g, "\n"))
    .refine((s) => s.trim().length >= 5, {
      message: "Please paste at least 5 characters of a project request.",
    })
    .refine((s) => s.length <= 8000, {
      message: "Request exceeds the 8,000 character limit. Please shorten or split it.",
    }),
});
