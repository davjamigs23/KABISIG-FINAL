# KABISIG Grand Audit Findings

## Summary

The review identified and fixed the following access-control, privacy, and synchronization gaps. This report documents the state after the fixes.

| # | Severity | File | Lines | Finding | Status |
|---|----------|------|-------|---------|--------|
| 1 | 🟠 HIGH | `backend/routes/public.routes.ts` | 89-192, 465-530 | Public expense responses included arbitrary expense titles/descriptions and exposed the title as a payee. Public program-budget detail also selected free-text fields. | Fixed: public responses now whitelist non-PII financial fields and use generic recipient disclosure. |
| 2 | 🟡 MEDIUM | `backend/routes/program.routes.ts` | 48-67, 303-310, 394-401 | Program create/update routes admitted every SK Official, while the UI grants program management to SK Kagawad. | Fixed: create/update now allow the Chairperson, Super Admin, or Kagawad sub-role only. |
| 3 | 🟡 MEDIUM | `backend/routes/admin.routes.ts` | 838-861 | Restriction listing could omit tenant filtering for a Chairperson session missing `tenant_id`. | Fixed: the route now rejects missing tenant scope before querying. |
| 4 | 🟡 MEDIUM | `backend/routes/user.routes.ts` | 1945-1958 | Suspended-user listing could omit tenant filtering for a Chairperson session missing `tenant_id`. | Fixed: the route now rejects missing tenant scope before querying. |
| 5 | ⚪ LOW | `frontend/src/App.tsx`; `frontend/src/components/SuperAdminPages.tsx` | 1723-1728; 615-635 | Super Admin federation analytics were fetched only on mount and could become stale after financial Realtime events. | Fixed: existing program, budget, and expense refresh versions trigger a fresh federation analytics request. |
| 6 | ⚪ LOW | `frontend/src/components/BarangayAdminPages.tsx` | 1645-1652, 2441 | A chart used a synthetic capacity of 10 and contained an unused “No Active Programs” placeholder series. | Fixed: removed the placeholder series and use the API capacity value without inventing a fallback. |

## Other checks

- Reviewed tenant scoping and role boundaries across authenticated program, budget, expense, youth-profile, document, announcement, audit, and analytics reads. Tenant-scoped roles are restricted to their tenant; federation-wide reads are limited to Super Admin paths.
- Confirmed server-side youth age-out registration blocking and program deletion restrictions are present.
- No `Math.random()` calls or matching synthetic chart placeholders were found in the reviewed Viewer, Super Admin, and Barangay Admin dashboard components.
- The tenant-filtered Realtime subscription already updates program, budget, and expense refresh versions for authorized tenant views; the Super Admin analytics refresh gap is addressed above.

## Validation

- Backend: `npm run build` — passed.
- Frontend: `npx tsc --noEmit` — passed.
- `git diff --check` — passed.
