# KABISIG Deployment Guide

KABISIG is a multi-tenant web system for youth profiling, SK programs, financial transparency, community engagement, and public information. This guide covers local setup, Supabase database initialization, and production deployment to Vercel.

## Prerequisites

- Node.js 20 LTS or later and npm
- A Supabase project with access to its SQL Editor and API settings
- A Vercel account and the Vercel CLI (`npm install --global vercel`)
- Optional: a Brevo account for email delivery and Meta/Facebook app credentials for page integration

## Install dependencies

Install the frontend and backend dependencies separately:

```powershell
Set-Location frontend
npm install

Set-Location ..\backend
npm install
```

## Environment variables

The repository includes separate templates for the frontend and backend:

- `frontend/.env.example`
- `backend/.env.example`

Copy each template to the local environment filename, then replace every placeholder with the values from your Supabase project and other providers. Do not commit `.env`, `.env.local`, or production secrets.

```powershell
Copy-Item frontend\.env.example frontend\.env.local
Copy-Item backend\.env.example backend\.env.local
```

### Frontend

Set these values in `frontend/.env.local` and in the Vercel frontend project's Environment Variables:

- `NEXT_PUBLIC_SUPABASE_URL`: Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Supabase publishable/anon key. This key is intended for browser use; protect data with RLS.
- `NEXT_PUBLIC_API_URL`: backend API base URL, including `/api`. Use `http://localhost:5000/api` locally and the deployed backend URL in production.

Only public client configuration belongs in frontend variables. Never put the Supabase service-role key or other secrets in a `NEXT_PUBLIC_*` variable.

### Backend

Set these values in `backend/.env.local` and in the Vercel backend project's Environment Variables:

- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: Supabase project URL and server-only service-role key.
- `SUPABASE_ANON_KEY`: Supabase anon key for server-side Auth operations.
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`: also used by shared Supabase initialization; set them to the same project URL and anon key.
- `PORT`, `NODE_ENV`, and `FRONTEND_URL`: local server port, runtime environment, and public frontend origin. Set `FRONTEND_URL` to the deployed frontend URL in production.
- `BREVO_API_KEY` and `BREVO_SENDER_EMAIL`: optional email-delivery credentials.
- `FACEBOOK_GRAPH_VERSION`, `FACEBOOK_INTEGRATION_ENCRYPTION_KEY`, `FACEBOOK_PAGE_ID`, and `FACEBOOK_PAGE_ACCESS_TOKEN`: optional Facebook integration settings. Generate a 32-byte encryption key and keep all Facebook credentials server-side.

The Supabase service-role key bypasses RLS. Keep it private, configure it only on the backend, and rotate it if it is ever exposed.

## Database migrations

1. Create a Supabase project and confirm its API URL and keys.
2. Open the project's **SQL Editor**.
3. Run every SQL migration in `backend/supabase/migrations/` in ascending filename order (`001_...sql`, `002_...sql`, and so on). Run each migration once and confirm it completes before proceeding.
4. Confirm the application tables, RLS policies, storage buckets, and functions created by the migrations are present before deploying.

`clean-database.sql` is a destructive reset script, not an installation migration. Do not run it on a database containing data you need to keep.

## Run locally

In separate terminals:

```powershell
Set-Location backend
npm run dev:server
```

```powershell
Set-Location frontend
npm run dev
```

The frontend runs at `http://localhost:3000`; the backend API runs at `http://localhost:5000/api`. Keep the local environment files in their respective project folders.

## Deploy to Vercel

Create two Vercel projects connected to this repository:

| Project | Root Directory | Configuration |
|---|---|---|
| Frontend | `frontend` | Next.js |
| Backend | `backend` | Node.js functions using `backend/vercel.json` |

Add the corresponding environment variables from the sections above to each Vercel project. Set `NEXT_PUBLIC_API_URL` to the production backend URL plus `/api`, and set the backend `FRONTEND_URL` to the deployed frontend origin. Redeploy after changing environment variables.

### Frontend deployment

```powershell
Set-Location frontend
vercel link --project kabisig-frontend
vercel --prod
```

### Backend deployment

```powershell
Set-Location backend
vercel link --project kabisig-backend
vercel --prod
```

For a first deployment, follow the Vercel prompts to link the directory to the appropriate project. Verify both deployments are **Ready** in Vercel and check that the frontend can reach the backend API.

## Verification

Before handing over a release:

```powershell
Set-Location frontend
npx tsc --noEmit
npm run build

Set-Location ..\backend
npm run build
```

Also verify Supabase environment variables, RLS, storage policies, email delivery (if enabled), and the production frontend-to-backend connection.
