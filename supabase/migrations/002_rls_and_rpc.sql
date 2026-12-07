-- StateSync Phase 2: Row Level Security Policies & Atomic RPC Functions
-- All authorization is strictly derived from auth.uid(). Never trust client-provided user_id or roles.

-- ============================================================================
-- 1. Authorization Helper Functions (SECURITY DEFINER with fixed search_path)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_workspace_owner(p_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspaces w
    WHERE w.id = p_workspace_id
      AND w.owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_workspace_member(p_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspaces w
    WHERE w.id = p_workspace_id
      AND w.owner_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.workspace_members m
    WHERE m.workspace_id = p_workspace_id
      AND m.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.can_write_workspace(p_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspaces w
    WHERE w.id = p_workspace_id
      AND w.owner_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.workspace_members m
    WHERE m.workspace_id = p_workspace_id
      AND m.user_id = auth.uid()
      AND m.role IN ('owner', 'editor')
  );
$$;

-- ============================================================================
-- 2. Enable Row Level Security on All Tables
-- ============================================================================

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_snapshots ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. RLS Policies
-- ============================================================================

-- workspaces:
-- Only authorized members/owners can read; only authenticated owner can create/update/delete.
DROP POLICY IF EXISTS "workspaces_select_authorized" ON public.workspaces;
CREATE POLICY "workspaces_select_authorized"
  ON public.workspaces
  FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(id));

DROP POLICY IF EXISTS "workspaces_insert_owner" ON public.workspaces;
CREATE POLICY "workspaces_insert_owner"
  ON public.workspaces
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "workspaces_update_owner" ON public.workspaces;
CREATE POLICY "workspaces_update_owner"
  ON public.workspaces
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "workspaces_delete_owner" ON public.workspaces;
CREATE POLICY "workspaces_delete_owner"
  ON public.workspaces
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- workspace_members:
-- Authorized members can view roster; ONLY workspace owner can insert/update/delete memberships
-- (prevents self-escalation of roles).
DROP POLICY IF EXISTS "workspace_members_select_authorized" ON public.workspace_members;
CREATE POLICY "workspace_members_select_authorized"
  ON public.workspace_members
  FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "workspace_members_insert_owner_only" ON public.workspace_members;
CREATE POLICY "workspace_members_insert_owner_only"
  ON public.workspace_members
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_workspace_owner(workspace_id));

DROP POLICY IF EXISTS "workspace_members_update_owner_only" ON public.workspace_members;
CREATE POLICY "workspace_members_update_owner_only"
  ON public.workspace_members
  FOR UPDATE
  TO authenticated
  USING (public.is_workspace_owner(workspace_id))
  WITH CHECK (public.is_workspace_owner(workspace_id));

DROP POLICY IF EXISTS "workspace_members_delete_owner_only" ON public.workspace_members;
CREATE POLICY "workspace_members_delete_owner_only"
  ON public.workspace_members
  FOR DELETE
  TO authenticated
  USING (public.is_workspace_owner(workspace_id));

-- device_sessions:
-- Strictly private to the authenticated user. Users cannot read or modify another user's devices.
DROP POLICY IF EXISTS "device_sessions_select_self" ON public.device_sessions;
CREATE POLICY "device_sessions_select_self"
  ON public.device_sessions
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "device_sessions_insert_self" ON public.device_sessions;
CREATE POLICY "device_sessions_insert_self"
  ON public.device_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "device_sessions_update_self" ON public.device_sessions;
CREATE POLICY "device_sessions_update_self"
  ON public.device_sessions
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "device_sessions_delete_self" ON public.device_sessions;
CREATE POLICY "device_sessions_delete_self"
  ON public.device_sessions
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- workspace_snapshots:
-- Authorized members can read; authorized writers can insert with their own auth.uid().
-- No UPDATE or DELETE policies are granted: snapshot history is append-only/immutable.
DROP POLICY IF EXISTS "workspace_snapshots_select_authorized" ON public.workspace_snapshots;
CREATE POLICY "workspace_snapshots_select_authorized"
  ON public.workspace_snapshots
  FOR SELECT
  TO authenticated
  USING (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS "workspace_snapshots_insert_authorized" ON public.workspace_snapshots;
CREATE POLICY "workspace_snapshots_insert_authorized"
  ON public.workspace_snapshots
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.can_write_workspace(workspace_id)
  );

-- ============================================================================
-- 4. Atomic Server-Side RPC Functions
-- ============================================================================

-- Atomically ensures the authenticated user has a default workspace and owner membership.
CREATE OR REPLACE FUNCTION public.ensure_default_workspace(
  p_name TEXT DEFAULT 'Q4 Launch Command'
)
RETURNS public.workspaces
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ws public.workspaces;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  -- Return first authorized workspace if one already exists
  SELECT w.*
  INTO v_ws
  FROM public.workspaces w
  WHERE w.owner_id = v_uid
     OR EXISTS (
       SELECT 1 FROM public.workspace_members m
       WHERE m.workspace_id = w.id AND m.user_id = v_uid
     )
  ORDER BY w.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    RETURN v_ws;
  END IF;

  INSERT INTO public.workspaces (owner_id, name, current_revision)
  VALUES (v_uid, COALESCE(NULLIF(trim(p_name), ''), 'Q4 Launch Command'), 0)
  RETURNING * INTO v_ws;

  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (v_ws.id, v_uid, 'owner')
  ON CONFLICT (workspace_id, user_id) DO NOTHING;

  RETURN v_ws;
END;
$$;

-- Atomically validates workspace membership, checks idempotency & revision conflicts,
-- allocates the next server_revision, and inserts the snapshot.
CREATE OR REPLACE FUNCTION public.upload_workspace_snapshot(
  p_workspace_id UUID,
  p_device_id TEXT,
  p_local_revision BIGINT,
  p_base_revision BIGINT,
  p_schema_version INTEGER,
  p_state JSONB,
  p_state_hash TEXT,
  p_reason TEXT DEFAULT 'autosave'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ws public.workspaces;
  v_existing public.workspace_snapshots;
  v_next_rev BIGINT;
  v_inserted public.workspace_snapshots;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  -- Verify write membership server-side
  IF NOT public.can_write_workspace(p_workspace_id) THEN
    RAISE EXCEPTION 'Not authorized to write snapshots to this workspace'
      USING ERRCODE = '42501';
  END IF;

  -- Lock workspace row to guarantee serialized atomic server_revision allocation
  SELECT *
  INTO v_ws
  FROM public.workspaces
  WHERE id = p_workspace_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workspace not found' USING ERRCODE = 'P0002';
  END IF;

  -- Idempotency check: if this exact (workspace, user, device, local_revision) was already uploaded
  SELECT *
  INTO v_existing
  FROM public.workspace_snapshots
  WHERE workspace_id = p_workspace_id
    AND user_id = v_uid
    AND device_id = p_device_id
    AND local_revision = p_local_revision
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'duplicate_acknowledged',
      'snapshot_id', v_existing.id,
      'server_revision', v_existing.server_revision,
      'current_workspace_revision', v_ws.current_revision,
      'created_at', v_existing.created_at
    );
  END IF;

  -- Conflict / stale-revision detection: base_revision must match current server revision
  IF p_base_revision < 0 OR v_ws.current_revision <> p_base_revision THEN
    RETURN jsonb_build_object(
      'status', 'conflict',
      'server_revision', v_ws.current_revision,
      'base_revision', p_base_revision,
      'message', 'Remote workspace revision does not match client base_revision'
    );
  END IF;

  -- Allocate next monotonic server_revision
  v_next_rev := v_ws.current_revision + 1;

  INSERT INTO public.workspace_snapshots (
    workspace_id,
    user_id,
    device_id,
    local_revision,
    server_revision,
    base_revision,
    schema_version,
    state,
    state_hash,
    reason
  )
  VALUES (
    p_workspace_id,
    v_uid,
    p_device_id,
    p_local_revision,
    v_next_rev,
    p_base_revision,
    p_schema_version,
    p_state,
    p_state_hash,
    COALESCE(NULLIF(trim(p_reason), ''), 'autosave')
  )
  RETURNING * INTO v_inserted;

  UPDATE public.workspaces
  SET current_revision = v_next_rev,
      name = COALESCE(NULLIF(trim(p_state->>'workspaceName'), ''), name),
      updated_at = now()
  WHERE id = p_workspace_id;

  UPDATE public.device_sessions
  SET last_synced_revision = GREATEST(last_synced_revision, v_next_rev),
      last_seen_at = now()
  WHERE user_id = v_uid
    AND device_id = p_device_id;

  RETURN jsonb_build_object(
    'status', 'accepted',
    'snapshot_id', v_inserted.id,
    'server_revision', v_inserted.server_revision,
    'created_at', v_inserted.created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_default_workspace(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ensure_default_workspace(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.upload_workspace_snapshot(UUID, TEXT, BIGINT, BIGINT, INTEGER, JSONB, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upload_workspace_snapshot(UUID, TEXT, BIGINT, BIGINT, INTEGER, JSONB, TEXT, TEXT) TO authenticated;
