# StateSync — Supabase Setup Guide (Phase 2)

This guide explains how to configure a real Supabase project for StateSync cross-device synchronization.

## 1. Create a Supabase Project

1. Go to [https://supabase.com](https://supabase.com) and create a new project.
2. Wait for the PostgreSQL database to finish provisioning.

## 2. Run the SQL Migrations

Open **SQL Editor** in the Supabase Dashboard and run these migration files in order:

1. `supabase/migrations/001_statesync_schema.sql`
   - Creates `workspaces`, `workspace_members`, `device_sessions`, and `workspace_snapshots`
   - Adds indexes and unique constraints
   - Adds `workspace_snapshots` to the `supabase_realtime` publication
2. `supabase/migrations/002_rls_and_rpc.sql`
   - Enables Row Level Security (RLS) on all four tables
   - Installs authorization helper functions and RLS policies derived strictly from `auth.uid()`
   - Creates atomic server-side RPC functions `ensure_default_workspace` and `upload_workspace_snapshot`

## 3. Configure Authentication

1. In Supabase Dashboard → **Authentication → Providers**, ensure **Email** is enabled.
2. For rapid hackathon / local testing, you may optionally disable **Confirm email** under **Authentication → Providers → Email** so new accounts can sign in immediately after registration.

## 4. Configure Local Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Fill in your project's public URL and **anon / publishable** key (from **Project Settings → API**):

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

> **Security Warning:** NEVER put `service_role` keys in `.env` or any frontend code. StateSync relies strictly on `auth.uid()` and PostgreSQL RLS policies.

## 5. Restart the Vite Dev Server

```bash
npm run dev
```

When valid credentials are detected, StateSync enables Cloud Authentication, Sync Center controls, Realtime cross-device notifications, and Device Manager sync. Without `.env`, StateSync continues operating cleanly in **LOCAL ONLY** mode.
