import { messageBody } from "./inputNormalizer";
import type { ProjectType, SlotKey } from "@/types/brief";

export type { ProjectType };
type Domain = Exclude<ProjectType, "auto">;
type Profile = {
  labels: Partial<Record<SlotKey, string>>;
  evidence: Partial<Record<SlotKey, RegExp>>;
  question: Partial<Record<SlotKey, [string, ...string[]]>>;
};
const profiles: Record<Domain, Profile> = {
  website: {
    labels: {},
    evidence: { deliverables: /\b(?:microsite|landing page|homepage)\b/i },
    question: { core_features: ["Which website features must work at launch?", "Contact form", "Booking", "Catalogue"] },
  },
  web_app: {
    labels: { core_features: "Workflows & Permissions", hosting_handover: "Deployment & Code Handover" },
    evidence: { deliverables: /\b(?:saas|web application|portal)\b/i,
      core_features: /\b(?:roles?|permissions?|onboarding|multi-tenant|SSO|workflow)\b/i },
    question: { core_features: ["Which web app workflows and roles are required?", "Admin", "Member", "Guest"],
      hosting_handover: ["Where should we deploy the app and transfer its source?"] },
  },
  mobile_app: {
    labels: { deliverables: "Platforms & Screens", hosting_handover: "Store Release & Handover" },
    evidence: { deliverables: /\b(?:ios|android|apk|mobile application)\b/i,
      core_features: /\b(?:attendance|check-in|schedule|push notifications|offline sync)\b/i,
      hosting_handover: /\b(?:testflight|app store|play store|google play|apple developer)\b/i },
    question: { deliverables: ["Which platforms and screens should we include?", "iOS", "Android", "Both"],
      hosting_handover: ["Who owns the developer accounts and handles store release?", "Your team", "Our team"] },
  },
  dashboard_data: {
    labels: { core_features: "Core Metrics & Views", content_assets_owner: "Data Sources & Access",
      hosting_handover: "Deployment & Access Handover" },
    evidence: { deliverables: /\b(?:power bi|looker|tableau|report)\b/i,
      core_features: /\b(?:KPI[s]?|metric|revenue|churn|margins|filters|views)\b/i,
      content_assets_owner: /\b(?:postgresql|csv|data source|read-only|database)\b/i,
      hosting_handover: /\b(?:workspace|\.?pbix|role-level access|publish)\b/i,
      definition_of_done: /\b(?:reconciled totals|walkthrough|validation)\b/i },
    question: { core_features: ["Which KPIs, filters and views are essential?", "Revenue", "Retention", "Margins"],
      content_assets_owner: ["Which data sources can we access, and who grants access?", "CSV", "Database", "API"],
      hosting_handover: ["Which workspace and access roles should we configure?"] },
  },
  video_design: {
    labels: { deliverables: "Deliverables & Formats", core_features: "Creative Requirements",
      content_assets_owner: "Raw Footage & Brand Assets", hosting_handover: "Delivery Format & Source Files" },
    evidence: { deliverables: /\b(?:4k|prores|figma|16:9|reels?|videos?|brand kit|mp4|cutdowns)\b/i,
      core_features: /\b(?:b-roll|captions|voiceover|animation|16:9|4k)\b/i,
      content_assets_owner: /\b(?:raw (?:studio )?footage|brand assets|b-roll)\b/i,
      hosting_handover: /\b(?:prores|mp4|source files|editable figma|project files)\b/i },
    question: { deliverables: ["Which cuts and export formats are required?", "Reels", "Landscape video", "Design files"],
      content_assets_owner: ["Who supplies raw footage and brand assets?", "Your team", "Our team"],
      hosting_handover: ["Which final exports and editable source files should we deliver?"] },
  },
  other: { labels: {}, evidence: {}, question: { deliverables: ["What specific outputs should we deliver?", "Files", "Service", "Physical items"] } },
};

const weights: [Domain, RegExp, number][] = [
  ["website", /\b(?:website|web site|landing page|homepage|microsite)\b/gi, 4],
  ["website", /\b(?:pages?|hosting|site)\b/gi, 1],
  ["mobile_app", /\b(?:mobile app(?:lication)?|android|ios|testflight|play store|app store)\b/gi, 4],
  ["web_app", /\b(?:web app(?:lication)?|saas|web portal|multi-tenant)\b/gi, 6],
  ["dashboard_data", /\b(?:dashboard|power bi|looker|tableau|analytics report)\b/gi, 5],
  ["dashboard_data", /\b(?:kpis?|postgresql|csv)\b/gi, 1],
  ["video_design", /\b(?:video|brand kit|reels?|figma|prores|raw footage|b-roll)\b/gi, 4],
];

export function detectProjectType(text: string): Domain {
  const body = messageBody(text);
  const scores = new Map<Domain, number>();
  let best: Domain = "other";
  for (const [type, pattern, weight] of weights) {
    const score = (scores.get(type) ?? 0) + (body.match(pattern)?.length ?? 0) * weight;
    scores.set(type, score);
    if (score > (scores.get(best) ?? 0)) best = type;
  }
  return best;
}

export function getProjectProfile(type: Domain) { return profiles[type]; }
export function resolveProfile(text: string, choice: ProjectType = "auto") {
  return choice === "auto" ? detectProjectType(text) : choice;
}
