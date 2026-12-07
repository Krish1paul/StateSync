# StateSync — Deployment Guide (Vercel)

StateSync is a static Vite + React + TypeScript Single Page Application (SPA) with local-first IndexedDB persistence and optional Supabase cloud synchronization.

## Recommended Platform: Vercel

The repository includes [vercel.json](../vercel.json) configured with:
- Framework: `vite`
- Build command: `npm run build` (`tsc -b && vite build`)
- Output directory: `dist`
- SPA routing fallback: rewrites all routes to `/index.html`

## Deploying to Vercel

### Option A: Vercel Dashboard (Git Integration)

1. Push the repository to GitHub, GitLab, or Bitbucket.
2. Open [https://vercel.com/new](https://vercel.com/new) and import the repository.
3. Confirm the detected build settings:
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. *(Optional — for Cross-Device Cloud Sync)* Under **Environment Variables**, add:

| Variable | Value | Scope |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://YOUR_PROJECT_REF.supabase.co` | Production, Preview, Development |
| `VITE_SUPABASE_ANON_KEY` | Your Supabase project **anon / publishable** key | Production, Preview, Development |

5. Click **Deploy**.

### Option B: Vercel CLI

```bash
npm install -g vercel
vercel
# For production deployment:
vercel --prod
```

## Running Without Supabase (Local-Only Demo Mode)

If `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are **not** configured in Vercel:
- The production build succeeds without errors.
- StateSync automatically runs in **Local-Only Mode** with full IndexedDB autosave, refresh recovery, Snapshot Timeline, Snapshot Comparison, and the isolated **Simulated Local Demo Mode**.
- No broken cloud controls or fake sync success indicators are shown.

## Security Checklist Before Deploying

- **Never** add a Supabase `service_role` key to Vercel frontend environment variables or commit `.env` to Git (`.env` is excluded in `.gitignore`).
- Ensure both SQL migrations (`supabase/migrations/001_statesync_schema.sql` and `002_rls_and_rpc.sql`) have been applied to your Supabase project before enabling cloud sign-in.
- In Supabase Dashboard → **Authentication → URL Configuration**, add your deployed Vercel URL (e.g., `https://your-app.vercel.app`) to **Site URL** and **Redirect URLs**.
