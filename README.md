# StateSync — Websites That Resume Themselves

**Local-first operational state capture, cross-device synchronization, and three-way conflict resolution for modern web applications.**

---

## 1. Problem Statement

Modern web applications have evolved into full operational workspaces — financial calculators, release pipelines, incident memos, and configurable dashboards. Yet when a user refreshes the page, closes a browser tab, experiences a crash, loses internet connectivity, or switches from a laptop to a tablet, their in-progress operational context disappears.

### Why Existing Web Applications Lose Operational Context

- **Ephemeral in-memory UI state:** Unsaved form inputs, active tabs, selected widgets, scroll positions, and temporary calculations live only in RAM.
- **Naive whole-object saves:** Applications that do persist state often overwrite entire blobs using last-write-wins, silently destroying concurrent edits made on another device.
- **Network-coupled workflows:** Cloud-only apps stall or drop edits when connectivity drops mid-session.

---

## 2. The StateSync Solution

StateSync demonstrates a complete **local-first continuity architecture** through its own interactive operational workspace application:

1. **Continuous Local Capture:** Every meaningful workspace edit is captured in Zustand and persisted atomically to IndexedDB (Dexie) via 650ms debounced autosave plus lifecycle flush hooks (`visibilitychange`, `pagehide`, `offline`).
2. **Non-Destructive Recovery:** On reload or restart, a hydration gate prevents default demo data from overwriting saved snapshots, validates stored records against a strict schema, and lets users resume or restore any historical revision as a new monotonic revision.
3. **Authenticated Cross-Device Sync (Supabase):** Pending local snapshots are queued idempotently, hashed canonically (SHA-256), and uploaded through an atomic PostgreSQL RPC (`upload_workspace_snapshot`) with row-level locking and Row Level Security. Supabase Realtime notifies other devices without overwriting active unsaved edits.
4. **Intelligent Three-Way Conflict Resolution:** When two devices diverge from the same base revision, a field-level three-way merge engine automatically merges independent changes (including ID-keyed widgets and checklist items) and surfaces only genuine overlapping conflicts for user review, custom editing, preview, and safe commit.

> **Scope Note:** StateSync demonstrates state continuity through its own workspace application and architecture. It does not inject into or automatically recover arbitrary third-party websites.

---

## 3. Key Features

- **Interactive Operational Workspace:** Editable workspace title, Q4 ARR Scenario Calculator (inputs + derived results), v2.4 Rollout Pipeline (workflow stage + checklist), Draft Memo buffer, Telemetry Region Filter, and Widget Inspector (order, span, accent, compact, pinned).
- **Local-First Persistence (Phase 1):** Dexie IndexedDB (`StateSyncDB` v4), 650ms debounced autosave, duplicate-write prevention, monotonic local revisions, hydration gate, and corrupted-snapshot fallback.
- **Cross-Device Cloud Sync (Phase 2):** Supabase Auth, PostgreSQL schema + RLS policies, atomic revision allocation RPC, exponential backoff retries, stranded-upload recovery, Realtime notifications, and private Device Manager.
- **Three-Way Conflict Resolution (Phase 3):** Field-level Base/Local/Remote merging, stable-ID array merging (`widgets`, `incompleteActions`), delete-vs-modify detection, Keep Local / Keep Remote / Custom Value resolution, schema-validated Merge Preview, and stale-server-revision protection.
- **Guided Onboarding & Isolated Local Demo Mode (Phase 4B):** 4-step first-time tour and an optional, clearly labeled **Simulated Local Demo Mode** that works without Supabase credentials.

---

## 4. Architecture Overview

### Diagram A: System Architecture

```mermaid
flowchart LR
    subgraph Client["React + TypeScript Frontend (Vite)"]
        UI["Workspace, Sync Center, Recovery Center, Conflict Manager, Device Manager"]
        Store["Zustand Stores (Workspace, Auth, CloudSync, Demo)"]
        Persist["Persistence Engine (650ms Debounce + Flush)"]
        Valid["Snapshot Validator & SHA-256 Hasher"]
        Merge["Three-Way Merge & Conflict Resolution Engine"]
        IDB[("Dexie / IndexedDB (snapshots, pendingSyncQueue, sessionMetadata, syncMetadata)")]
    end

    subgraph Cloud["Supabase Backend (Optional)"]
        Auth["Supabase Auth (Email/Password JWT)"]
        RPC["Atomic PostgreSQL RPC (upload_workspace_snapshot)"]
        PG[("PostgreSQL + RLS (workspaces, workspace_members, device_sessions, workspace_snapshots)")]
        RT["Supabase Realtime (workspace_snapshots INSERT)"]
    end

    UI <--> Store
    Store --> Persist
    Persist --> Valid
    Valid --> IDB
    IDB --> UI
    Store <--> Merge
    Merge --> Valid
    Persist <--> RPC
    UI <--> Auth
    Auth --> RPC
    RPC --> PG
    PG --> RT
    RT --> Store
```

### Diagram B: Local-First Persistence & Synchronization Lifecycle

```mermaid
sequenceDiagram
    participant User
    participant Store as Zustand Store
    participant Engine as Persistence Engine
    participant IDB as Dexie / IndexedDB
    participant Sync as CloudSyncService
    participant RPC as Supabase RPC (FOR UPDATE)

    User->>Store: Edit workspace / widget / memo
    Store->>Engine: Increment mutationVersion (post-hydration)
    Engine->>Engine: Debounce 650ms (or flush on pagehide/offline)
    Engine->>IDB: Atomic tx: snapshots + pendingSyncQueue + sessionMetadata
    Note over Engine,IDB: Status: "Saved on this device"

    alt Online & Authenticated
        Sync->>IDB: Read user's pendingSyncQueue (ascending rev)
        Sync->>RPC: upload_workspace_snapshot(base_revision, state_hash, state)
        alt base_revision == current_revision
            RPC-->>Sync: accepted (server_revision = N+1)
            Sync->>IDB: Mark processed & advance syncedServerRevision
            Note over Sync: Status: "Synced to Cloud"
        else base_revision != current_revision
            RPC-->>Sync: conflict (server_revision)
            Sync->>IDB: Preserve local snapshot & flag conflict
            Note over Sync: Enter Three-Way Merge Engine
        end
    else Offline or Local-Only
        Note over IDB: Queue preserved safely until reconnection
    end
```

### Diagram C: Three-Way Conflict Resolution Flow

```mermaid
flowchart TD
    Start["Conflict Detected (Base Rev vs Local Rev vs Remote Rev)"] --> Load["Load Base Snapshot, Local State, and Validated Remote Snapshot"]
    Load --> Compare["Field-Level Three-Way Merge (Scalars + Stable-ID Arrays)"]
    Compare --> Auto{"Only one side changed or both identical?"}
    Auto -- Yes --> KeepAuto["Record Auto-Merged Field"]
    Auto -- No --> Flag["Classify Conflict (manual_required, structural, delete_modify)"]
    KeepAuto --> CheckCount{"Any unresolved conflicts?"}
    Flag --> CheckCount
    CheckCount -- No --> AutoCommit["Auto-Merge & Commit Safely"]
    CheckCount -- Yes --> ManualUI["Conflict Manager UI (Keep Local / Keep Remote / Custom)"]
    ManualUI --> Preview["Schema-Validated Merge Preview"]
    Preview --> Commit["Save New Local Revision + Upload via Atomic RPC"]
    Commit --> Stale{"Server revision changed during merge?"}
    Stale -- Yes --> ReCompare["Reject Stale Commit & Re-Compare Against Newer Remote"]
    ReCompare --> ManualUI
    Stale -- No --> Done["Server Confirmed & Original Snapshot History Preserved"]
```

---

## 5. Technology Stack

- **Frontend:** React 19, TypeScript, Vite 6
- **UI & Styling:** Tailwind CSS v4, shadcn/ui primitives (Radix UI, CVA, `tailwind-merge`), Lucide icons
- **State Management:** Zustand
- **Local Persistence:** IndexedDB via Dexie (`dexie`, `dexie-react-hooks`)
- **Cloud Backend (Optional):** Supabase (`@supabase/supabase-js`) — Auth, PostgreSQL, Row Level Security, Realtime
- **Testing:** Vitest, `fake-indexeddb`

---

## 6. Data Integrity & Security

- **Schema Validation:** Every snapshot is validated via `validatePersistedState()` / `validateSnapshotRecord()` before local persistence, before cloud upload, and before local/remote restoration. Corrupted or unsupported-schema records are skipped in favor of the last known valid snapshot.
- **Canonical State Hashing:** Operational states are canonically serialized (recursively sorted keys) and hashed with SHA-256 before upload and verified upon remote download.
- **Server-Side Authorization & Locking:** All four PostgreSQL tables enforce Row Level Security derived strictly from `auth.uid()`. `upload_workspace_snapshot` locks the workspace row (`FOR UPDATE`), verifies membership via `can_write_workspace()`, enforces idempotency on `(workspace_id, user_id, device_id, local_revision)`, and rejects stale `base_revision` writes atomically.
- **Account Isolation:** Local queue items are scoped by `userId`. Logging out preserves local IndexedDB data without deleting snapshots, and one user's queued edits are never uploaded under another user's account.
- **Zero Frontend Secrets:** Only public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are used in the browser; `service_role` keys are never referenced.

---

## 7. Local Installation & Commands

### Prerequisites

- Node.js 20+
- npm 10+

### Setup & Run

```bash
npm install
npm run dev
```

### Verification Commands

```bash
npm test       # Run Vitest + fake-indexeddb suite (32 tests)
npm run lint   # Run TypeScript type check (tsc --noEmit)
npm run build  # Type-check and build production bundle (dist/)
npm run preview # Preview production build locally
```

---

## 8. Demo Mode Instructions (No Supabase Required)

StateSync works out of the box without any backend credentials:

1. Start the app with `npm run dev`.
2. Complete or skip the 4-step **Onboarding Tour** (or click **Start with Local Demo Bar**).
3. Toggle **Demo Mode** in the sidebar footer (or Settings) to display the **Simulated Local Demo** bar.
4. Click **Simulate Edit & Save** to test real IndexedDB persistence and browser refresh recovery.
5. Click **Simulate Conflict** to run a realistic Laptop vs. Simulated Tablet divergence through the real three-way merge engine, resolve overlapping fields in **Conflict Manager**, inspect the validated preview, and commit.
6. Click **Reset Demo** to reset live demo inputs without deleting historical IndexedDB snapshots.

> **Note:** Simulated Demo Mode is automatically disabled when signed into a real Supabase account so authenticated workspaces are never contaminated.

---

## 9. Supabase Setup (Optional Cross-Device Cloud Sync)

See [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) for complete instructions:

1. Create a Supabase project.
2. Run [supabase/migrations/001_statesync_schema.sql](supabase/migrations/001_statesync_schema.sql) and [supabase/migrations/002_rls_and_rpc.sql](supabase/migrations/002_rls_and_rpc.sql) in the Supabase SQL Editor.
3. Enable Email authentication in **Authentication → Providers**.
4. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
5. Restart `npm run dev`.

---

## 10. Deployment Instructions

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [vercel.json](vercel.json).

- **Recommended host:** Vercel (configured with Vite build + SPA rewrite fallback to `/index.html`).
- Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Project Settings → **Environment Variables** to enable cloud sync, or leave them unset to deploy in **Local-Only Demo Mode**.

---

## 11. Known Limitations

- **Live two-device cloud sync verification:** All 32 automated tests run against `fake-indexeddb` and mocked Supabase clients; real two-device cloud sync requires connecting a live Supabase project via `.env`.
- **Browser force-kill window:** Lifecycle flush events (`visibilitychange`, `pagehide`) are best-effort; continuous 650ms debounced autosave limits potential loss during sudden OS termination.
- **Draft memo conflict granularity:** Concurrent conflicting edits to `unsavedText` are resolved at the field level (Keep Local / Keep Remote / Custom textarea) rather than character-level CRDT merging.
- **First-party workspace scope:** StateSync demonstrates continuity within its own workspace architecture rather than injecting into arbitrary third-party websites.
