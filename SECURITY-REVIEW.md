# Super Admin Access Review

## Scope and disposition

Reviewed Super Admin dashboard behavior, backend authorization boundaries, federation analytics, credentials administration, and official rosters. The findings below were corrected in the working tree. The code changes are separate from this report commit.

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟠 HIGH | `backend/routes/program.routes.ts` | 304-310, 395-401, 495-515, 730, 965-967 | Super Admin access extended to tenant program writes, attendance changes, and participant-level registration details. Tenant mutations and sensitive registration reads are now limited to Barangay roles. | 9/10 |
| 2 | 🟠 HIGH | `backend/routes/budget.routes.ts`; `backend/routes/inventory.routes.ts` | budget: 355-359, 450-454, 560-564, 825-829, 990-995; inventory: 52-56, 84-88, 128-132 | Super Admin could perform tenant budget/expense and inventory mutations. Write routes now require Barangay roles; city-wide financial and inventory reads remain available for oversight. | 9/10 |
| 3 | 🟠 HIGH | `backend/routes/user.routes.ts` | 1618-1624, 2176-2182 | Super Admin access included youth ID review and the youth directory. ID review is Chairperson-only and the directory is restricted to Barangay Admins and SK Officials. | 9/10 |
| 4 | 🟠 HIGH | `backend/routes/document.routes.ts`; `backend/routes/announcement.routes.ts`; `backend/routes/feedback.routes.ts`; `backend/routes/social.routes.ts`; `backend/routes/notifications.routes.ts` | documents: 94-98, 366-370, 435-439, 493-497, 595-599; announcements: 209-213, 286-290, 401-405; feedback: 491; social: 227-231; notifications: 65-70 | Super Admin role exceptions could reach tenant document review, publishing, feedback response, Facebook publishing, or notification writes. Tenant write/review operations are now limited to Barangay roles; intended oversight reads remain. | 9/10 |
| 5 | 🟠 HIGH | `backend/routes/barangay.routes.ts` | 415-455 | The Super Admin tenant-settings route could also change a Barangay's total budget and fiscal year, bypassing the Chairperson-owned budget workflow. Those fields now return 403 for Super Admin changes. | 9/10 |
| 6 | 🟠 HIGH | `backend/routes/poll.routes.ts`; `backend/routes/analytics.routes.ts` | polls: 59-63, 116-132; analytics: 26, 99 | Super Admin could create/vote in tenant polls and write tenant budget alerts or compliance records. Poll creation/voting and tenant alert/compliance writes are now denied to Super Admin. | 9/10 |
| 7 | 🟡 MEDIUM | `backend/routes/analytics.routes.ts` | 522-526, 576-580 | Federation analytics query failures could be mistaken for empty totals. The endpoint now returns an explicit 500 error for failed program or feedback aggregates. | 9/10 |

## Verified behavior

- Federation charts and totals use database-backed API data; no dummy chart arrays were found. Empty results render as empty/zero data.
- Barangay counts use the loaded registry count rather than a hardcoded 27. The live deployed count cannot be verified from source.
- Credential lookup/update, Chairperson assignment, official invites/resends, and Barangay settings are wired to their corresponding APIs. LYDP report generation uses the loaded data snapshot and the browser print/save flow rather than a server-side report API.
- Pending invitations remain visible in Barangay management; officials modals show only active, setup-complete officials and calculate their counts from that filtered roster.
- Global audit, analytics, budget summaries, and oversight reads remain available to Super Admin.
- Deployment/Incognito verification was not performed, so live database values and role workflows still need confirmation after deployment.

## Validation

- `backend`: `npm run build` — passed.
- `frontend`: `npx tsc --noEmit` — passed.
- `git diff --check` — passed (Git emitted only line-ending normalization warnings).
