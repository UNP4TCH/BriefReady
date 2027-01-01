# BriefReady

Epistemic-first freelance client brief auditor and scope reconciler.

**[Open the live demo](https://brief-ready-flame.vercel.app/)** · [How it works](https://brief-ready-flame.vercel.app/how-it-works) · [Evidence](https://brief-ready-flame.vercel.app/evidence)

## Try a scope change

Turn on **Local Only Mode (No AI)** to test immediately without a login or API key. Leave it off to try live Gemini when available. Use fictional data for the demo.

1. Paste the following request and select **Analyze Request**.

   > Need a 3-page website. Actually 8 pages. Budget is ₹40,000. Budget is ₹65,000. No blog.

2. Check the audit against the original message. The page count and budget need clarification. The blog stays out of the checklist.
3. In **Client Questions**, give ReplyLoop this reply: **Confirm 8 pages and a budget of INR 80000.**
4. Compare the updated brief, checklist and readiness count. Use **Undo** to restore both contradictions.

## What counts as evidence?

Freelancers often quote from scattered messages. A client can change a number, rule out a feature or describe a preference as “modern.” A summary that silently chooses one interpretation can turn uncertainty into a commitment.

| Stage | Decision rule |
| --- | --- |
| [EvidenceGuard](src/lib/evidenceGuard.ts) | Check proposed facts against exact source spans, negation, relevance and context. Quarantine unsupported claims. A model suggestion alone cannot confirm scope. |
| [ScopeSense](src/lib/scopeSense.ts) | Detect conflicting dates or budgets (`CONFLICTING_DATES_OR_BUDGETS`), quantities (`CONFLICTING_COUNTS`) and exclusions (`EXCLUDED_VS_REQUESTED`). The [audit engine](src/lib/auditEngine.ts) holds disputed facts as **Unclear** and asks a Priority 1 question without repeating the conflict at lower priorities. |
| [ReplyLoop](src/lib/replyLoop.ts) | Reconcile replies across the audit, brief, checklist and readiness score. Review conflicting changes, undo a reconciliation or reopen a validated JSON session. |
| [Export provenance](src/lib/exportFormatter.ts) | Markdown and plain text label freelancer changes with `[Manually edited]`, `[Manually confirmed — verify with client]` or `[Added manually]` and include a provenance note. |

## Verified benchmarks

| Check | Result |
| --- | --- |
| Vitest | 341/341 passed |
| [Evaluation](scripts/runEval.ts) | 20 requests × 2 modes = 40 runs |
| Source verification | 0 unquoted confirmations out of 82 |
| Exclusion handling | 0 checklist leaks in 40 checks |
| Reconciliation and conditional deadlines | 6 reply checks and 8 deadline checks passed |
| Initial JavaScript transfer on `/` | 159,690 B in a local production build |
| Chrome accessibility and runtime checks on `/` | 0 axe-core WCAG AA violations in light and dark modes, 0 console, CSP or hydration errors |

The fixed corpus compares deterministic local extraction with simulated adversarial AI output. It does not measure live Gemini accuracy. The browser checks covered 1280×800 and 375×812. Automated scans do not establish full accessibility compliance.

## Privacy and security

- WhatsApp `.txt` exports, `.eml` files, screenshots and voice notes are read in the browser. OCR and transcription load on demand. First use of voice transcription downloads model weights.
- **Local Only Mode** keeps request and reply analysis on the device. With AI enabled, the server sends text to Gemini. A local fallback may follow an attempted AI request. Reversible client-side masking covers detected emails and phone numbers. Review the text before sending.
- Drafts use `sessionStorage`. BriefReady has no server-side draft database and uses no `localStorage`. Downloaded JSON sessions contain project data and should be kept private.
- A [Content Security Policy](next.config.ts) restricts resource loading. Source verification and adversarial tests help resist prompt injection. Review the linked quotes before quoting a price.

## Stack and routes

Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, Zod and Vitest. Gemini Flash-Lite (`gemini-3.1-flash-lite`) provides optional extraction with a deterministic fallback. The browser lazy-loads `tesseract.js` and `@huggingface/transformers`.

| Route | Purpose |
| --- | --- |
| `/` | Workbench, seven samples, source-linked audit, editable brief, checklist and client questions |
| `/how-it-works` | Workflow and privacy choices |
| `/evidence` | Evaluation results, examples and limitations |
| `POST /api/analyze` | Server analysis endpoint for AI-enabled requests |

## Local quickstart

Use Node.js 24 and npm. From the repository root, run:

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and enable Local Only Mode. No environment file is needed for that path. Development and production builds prepare browser engine assets automatically.

For AI or deployment, configure these settings in an ignored `.env.local` or the hosting environment. Restart the dev server after changes.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Server-only credential required for live Gemini. Never commit it. |
| `GEMINI_MODEL` | Optional model override. Defaults to `gemini-3.1-flash-lite`. |
| `NEXT_PUBLIC_APP_URL` | Public site origin for canonical URLs and metadata. Set it to the deployed origin because the [fallback](src/app/site.ts) differs from the demo URL. |

Stop the development server before building. Run the checks and serve the production build with:

```sh
npx tsc --noEmit --incremental false
npx vitest run --no-cache
npm run lint
npm run eval
npm run build
npm run start
```

## Limitations

- Draft recovery is tab-scoped. Save a JSON session before closing the tab to resume later. There is no multi-user backend or account sync.
- Local rules can miss unfamiliar idioms and nuanced revisions. OCR and voice transcripts can also be wrong.
- A matching quote establishes what the client wrote. It cannot establish intent, estimate a price or guarantee delivery.
