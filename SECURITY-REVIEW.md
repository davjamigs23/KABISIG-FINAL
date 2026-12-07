# KABISIG Security Implementation Review

## Scope and limitations

This document records security mechanisms visible in the repository source and Supabase migration files. It is an implementation review, not a penetration test, independent certification, or guarantee that every route and deployed database is secure. No production database, Vercel configuration, or live user workflow was exercised for this document. Security properties must be verified against the actual deployed environment and the complete migration history.

## Authentication and role checks

- `backend/middleware/auth.ts` validates bearer tokens through Supabase Auth, loads the corresponding `users` profile, and attaches the database-derived role and tenant context to the request.
- The same middleware provides `requireActiveUser` and `requireRoles(...)` guards. These check account status and the explicitly allowed role names; route handlers compose them with endpoint-specific authorization.
- Chairperson and SK Official accounts are gated from protected requests until active and setup-complete, with narrowly allowed setup and current-user routes.
- Representative route modules use role guards for privileged actions. For example, budget entry uses Treasurer-specific guards, while document upload/review routes require Barangay roles. The exact policy is route-specific; a shared role guard alone does not establish tenant isolation.

## Tenant isolation and database controls

- The migrations enable RLS on core tables, including users, resident profiles, programs, registrations, attendance, budgets, expenses, inventory, documents, feedback, polls, and notifications.
- Policies in `backend/supabase/migrations/001_kabisig_schema.sql` use the authenticated user's ID and `public.get_auth_user_tenant_id()` for user-owned and tenant-scoped access. Other policies explicitly grant selected oversight roles additional access. Policies differ by table and operation; they should be reviewed as a set rather than treated as one universal rule.
- In particular, several `FOR ALL` policies in migration `001` include `SUPER_ADMIN` in their write allowance for program, budget, expense, inventory, and document tables. Any tighter Super Admin restriction in Express routes is an application-layer control and is not mirrored by those SQL policies for direct authenticated database access.
- `backend/supabase/migrations/027_protect_user_authorization_fields.sql` adds a trigger that rejects authenticated-client updates to authorization fields such as role, tenant, status, official role, and setup state.
- The backend creates a Supabase service-role client in `backend/services/supabase.service.ts`. Service-role requests bypass RLS, so backend routes using that client must enforce their own authentication, role, tenant, and response-field restrictions. RLS is not a substitute for these checks.

## Public response minimization

- `backend/routes/public.routes.ts` rejects methods other than GET, HEAD, and OPTIONS with HTTP 405.
- The public officials endpoint filters to role IDs 2 and 3, active accounts, completed setup, and assigned tenants. It groups the response by Barangay and emits display name, official role, avatar URL, and Barangay name rather than email, phone, or address fields.
- Public expense and document endpoints filter for approved records and map database rows into limited response objects. The public document response includes a time-limited signed URL. Public programs are filtered to the configured public statuses and mapped to a public response shape.
- These protections are endpoint-specific, not a blanket claim that all public payloads contain no identifiers or personal information. For example, public announcements retain content fields and author display name, as well as record/tenant identifiers in the current query. Review each public response contract before adding fields or exposing a new endpoint.
- Public routes use the service-role client, making explicit server-side filters and response mapping especially important.

## HTML report output

`frontend/src/components/ViewerPages.tsx` defines `escapeHtml` and applies it to dynamic text values inserted into the public financial report HTML before `document.write` is called. Numeric amounts are converted to numbers before formatting. This control is scoped to the report template shown in that component; it should not be interpreted as a general sanitizer for arbitrary HTML or as proof that every rendering path is XSS-safe.

## Configuration and secret handling

- Supabase and integration credentials are read from environment variables by the frontend hooks and backend services/routes.
- `.env.example` files contain placeholders. Local `.env.local` files are ignored by the repository's root and project ignore rules. The frontend should contain only public configuration; Supabase service-role, Brevo, Facebook access, and encryption secrets belong in backend-only configuration.
- Supabase anon keys are browser-visible by design and depend on correctly configured RLS. Service-role keys are privileged secrets and must never be shipped to the browser or source archive.

## Verification status

The statements above are based on source and migration inspection. This review did not execute a role-by-role integration test, query the live database's installed RLS policies, inspect production secrets/settings, or perform a penetration test. Type-check/build status is not asserted here; run the checks in `README.md` for the current checkout and verify the corresponding deployment separately.
