# KABISIG

KABISIG is a web-based information system for Sangguniang Kabataan (SK) governance. It provides youth registration and profiling, program and attendance management, financial reporting, community engagement, administrative dashboards, and a public transparency portal.

## Technology

- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS 4, Recharts, D3, and lucide-react.
- **Backend:** Express 5 and TypeScript, with Zod validation.
- **Data and identity:** Supabase PostgreSQL, Auth, Row Level Security (RLS), and Storage.
- **Email:** Brevo API.
- **Deployment:** Vercel.

## Repository layout

```text
frontend/
  app/                 Next.js app entry points
  pages/               Next.js pages
  public/              Static assets
  src/
    components/        Role dashboards and shared UI
    hooks/             Realtime and tenant hooks
    lib/               API client and utilities
    App.tsx             Main application and role routing
    types.ts            Shared frontend types
  .env.example
  package.json

backend/
  middleware/          Authentication and role guards
  routes/              Express API route modules
  services/            Supabase and application services
  supabase/migrations/ SQL schema, functions, policies, and updates
  types/
  utils/
  server.ts             Express entry point
  vercel.json           Vercel function routing
  .env.example
  package.json

clean-database.sql      Destructive database reset script; not a normal migration
SECURITY-REVIEW.md      Source-based security implementation review
```

## Prerequisites

- Node.js 20 LTS or later and npm
- A Supabase project
- Vercel account/CLI for deployment
- Optional Brevo and Facebook Page integration credentials

## Local setup

Run commands from the repository root unless noted.

### 1. Configure environment variables

Copy the templates and fill in the values for your own project:

```powershell
Copy-Item frontend\.env.example frontend\.env.local
Copy-Item backend\.env.example backend\.env.local
```

The frontend template contains browser-visible Supabase URL/anon key and the backend API URL. The backend template contains server settings, Supabase server keys, and optional Brevo/Facebook settings. Keep real credentials in the ignored `.env.local` files or deployment environment settings; never put service-role keys or provider secrets in frontend variables or source control. The Supabase anon key is intended for browser use and must be paired with suitable RLS policies.

Set `NEXT_PUBLIC_API_URL` to the backend base URL including `/api` (locally: `http://localhost:5000/api`). For the backend, set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `FRONTEND_URL`. Optional integrations require their corresponding backend variables; see `backend/.env.example`.

### 2. Install dependencies

```powershell
Set-Location frontend
npm ci

Set-Location ..\backend
npm ci
```

### 3. Initialize the database

In the Supabase Dashboard, open **SQL Editor** and apply all SQL files in `backend/supabase/migrations/` in ascending filename order. The current migration set includes `001`–`005` and `007`–`027`; `006` is not present. Execute each available migration once and verify it succeeds before moving to the next.

`clean-database.sql` is a destructive reset script. Do not run it as part of routine installation or against a database whose data must be retained.

### 4. Start the applications

Start the backend in one terminal:

```powershell
Set-Location backend
npm run dev:server
```

Start the frontend in another terminal:

```powershell
Set-Location frontend
npm run dev
```

The frontend development server defaults to `http://localhost:3000`; the backend defaults to `http://localhost:5000` with API routes under `/api`.

## Deployment

The repository is arranged for separate Vercel projects:

| Project | Vercel Root Directory | Framework/configuration |
|---|---|---|
| Frontend | `frontend` | Next.js |
| Backend | `backend` | Node.js function; `backend/vercel.json` routes requests to `server.ts` |

Configure each project's environment variables in Vercel before deploying. Set the frontend `NEXT_PUBLIC_API_URL` to the deployed backend URL plus `/api`, and set the backend `FRONTEND_URL` to the deployed frontend origin. Keep Supabase service-role and provider secrets exclusively in backend environment settings.

Deploy from each project directory after linking it to the correct Vercel project:

```powershell
Set-Location frontend
vercel --prod

Set-Location ..\backend
vercel --prod
```

Review the Vercel deployment output and confirm the frontend can reach the backend API after deployment.

## Checks

```powershell
Set-Location frontend
npx tsc --noEmit
npm run build

Set-Location ..\backend
npx tsc --noEmit
npm run build
```

Also verify Supabase policies and storage access in the target project. The source-based security notes and review limitations are documented in [SECURITY-REVIEW.md](./SECURITY-REVIEW.md).
