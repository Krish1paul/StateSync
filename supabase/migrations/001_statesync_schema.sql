-- StateSync Phase 2: Core Cross-Device Synchronization Schema
-- Run in Supabase SQL Editor or via Supabase CLI migrations.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Workspaces
CREATE TABLE IF NOT EXISTS public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  current_revision BIGINT NOT NULL DEFAULT 0 CHECK (current_revision >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspaces_owner_id
  ON public.workspaces(owner_id);

-- 2. Workspace Members (supports owner + authorized collaborators)
CREATE TABLE IF NOT EXISTS public.workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_members_user_id
  ON public.workspace_members(user_id);

CREATE INDEX IF NOT EXISTS idx_workspace_members_workspace_id
  ON public.workspace_members(workspace_id);

-- 3. Device Sessions
CREATE TABLE IF NOT EXISTS public.device_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL CHECK (char_length(trim(device_id)) > 0),
  device_name TEXT NOT NULL,
  browser_info TEXT NOT NULL,
  last_synced_revision BIGINT NOT NULL DEFAULT 0 CHECK (last_synced_revision >= 0),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_device_sessions_user_last_seen
  ON public.device_sessions(user_id, last_seen_at DESC);

-- 4. Workspace Snapshots (immutable revision history)
CREATE TABLE IF NOT EXISTS public.workspace_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  local_revision BIGINT NOT NULL CHECK (local_revision >= 1),
  server_revision BIGINT NOT NULL CHECK (server_revision >= 1),
  base_revision BIGINT NOT NULL DEFAULT 0 CHECK (base_revision >= 0),
  schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
  state JSONB NOT NULL,
  state_hash TEXT NOT NULL CHECK (char_length(trim(state_hash)) > 0),
  reason TEXT NOT NULL DEFAULT 'autosave',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, server_revision),
  UNIQUE (workspace_id, user_id, device_id, local_revision)
);

CREATE INDEX IF NOT EXISTS idx_workspace_snapshots_ws_server_rev
  ON public.workspace_snapshots(workspace_id, server_revision DESC);

CREATE INDEX IF NOT EXISTS idx_workspace_snapshots_user_created
  ON public.workspace_snapshots(user_id, created_at DESC);

-- Enable Supabase Realtime notifications on workspace_snapshots
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'workspace_snapshots'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.workspace_snapshots;
  END IF;
END $$;
