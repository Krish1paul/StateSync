# StateSync — Hackathon Pitch & Presentation Guide

## A. One-Line Pitch

**StateSync — Websites That Resume Themselves:** A local-first operational state continuity engine that saves, recovers, synchronizes, and intelligently merges a user's unfinished workspace across crashes, offline periods, and multiple devices.

---

## B. Problem Statement

Modern web applications act as mission-critical workspaces — financial models, deployment checklists, incident memos, and configurable dashboards. Yet browser tabs are fragile: a refresh, accidental closure, crash, dropped Wi-Fi connection, or switching from laptop to tablet wipes out unsaved operational context. When apps do add basic cloud sync, they typically use naive whole-object last-write-wins, silently overwriting concurrent edits made on another device.

---

## C. Proposed Solution

StateSync implements a **local-first, revision-aware state continuity architecture**:
- **Continuous Local Persistence:** Captures full operational state (workspace title, widget layout & properties, calculator inputs & derived outputs, workflow stage, checklist, unsaved draft memo, active tab, UI filters, scroll position) into IndexedDB via atomic Dexie transactions with 650ms debounced autosave.
- **Non-Destructive Session Recovery:** Uses a startup hydration gate and schema validation to detect unfinished sessions without overwriting saved data, and lets users restore any historical revision as a new monotonic revision.
- **Cross-Device Cloud Sync (Supabase):** Queues changes idempotently, verifies canonical SHA-256 hashes, uploads via an atomic PostgreSQL RPC with row-level locking, and notifies other devices via Realtime without clobbering active unsaved edits.
- **Three-Way Intelligent Conflict Resolution:** Compares Base, Local, and Remote snapshots at the field level (and by stable ID for widgets & checklists), automatically merging independent changes and presenting only genuine overlapping conflicts for user decision and validated preview.

---

## D. Target Users & Use Cases

- **Operations & SRE teams** drafting incident memos and rollout checklists during unstable connectivity.
- **Finance & RevOps analysts** running live ARR/unit-economics scenarios across desktop and tablet during customer calls.
- **SaaS product teams** who want a reference local-first continuity architecture that prevents silent data loss without complex CRDT rewrites.

---

## E. Key Differentiators

1. **Local-First by Default:** Works completely offline and without an account; cloud sync layers cleanly on top.
2. **Honest Sync Semantics:** Explicitly separates *"Saved on this device"* from *"Synced across your devices"* — never shows cloud-synced status until the server RPC confirms receipt.
3. **Field-Level Three-Way Merging (Not Last-Write-Wins):** Independent edits to different fields, widgets, or checklist items merge automatically; delete-vs-modify conflicts are preserved and surfaced explicitly.
4. **Non-Destructive History:** Dismissing recovery never deletes snapshots, and restoring an older snapshot creates a new monotonic revision rather than erasing history.

---

## F. Technical Architecture

- **Frontend & State:** React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, Zustand.
- **Local Engine:** Dexie IndexedDB (`snapshots`, `pendingSyncQueue`, `sessionMetadata`, `syncMetadata`), schema validation (`validatePersistedState`), canonical SHA-256 hashing.
- **Cloud Engine (Optional):** Supabase Auth, PostgreSQL with Row Level Security on all 4 tables, atomic `upload_workspace_snapshot` RPC (`SELECT ... FOR UPDATE`), and Supabase Realtime `postgres_changes`.
- **Conflict Engine:** Generic three-way scalar & stable-ID collection merger (`mergeEngine.ts`) + safe commit pipeline with stale-server-revision detection (`conflictResolutionService.ts`).

---

## G. Technical Challenges Solved

1. **Preventing Hydration Overwrites:** Implemented an explicit `isHydrated` gate so default Zustand state can never overwrite existing IndexedDB snapshots on startup.
2. **Preventing Realtime `baseRevision` Poisoning:** Separated `syncedServerRevision` (true local base) from `latestServerRevision` (Realtime-notified revision) so an unmerged device cannot accidentally bypass server stale-revision checks.
3. **Mid-Upload Crash Recovery:** Stranded `'processing'` queue items after a page refresh are safely recovered to `'pending'` and deduplicated server-side via unique `(workspace_id, user_id, device_id, local_revision)` constraints.
4. **Stable-ID Collection Merging:** Widgets and checklist actions merge by stable `id` rather than array index, cleanly handling concurrent additions, deletions, property updates, and delete-vs-modify conflicts.

---

## H. Security & Data Integrity

- **Row Level Security** enabled on `workspaces`, `workspace_members`, `device_sessions`, and `workspace_snapshots`, deriving identity strictly from `auth.uid()`.
- **Append-only snapshot history** (no UPDATE/DELETE policies for users).
- **Account isolation:** Local pending queue items are scoped by `userId` so logging out preserves local data and signing into another account never uploads the previous user's queue.
- **No frontend secrets:** Only public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are used; zero `service_role` references exist in frontend code.

---

## I. Current Implementation & Limitations

**Implemented & Verified (32/32 automated tests passing):**
- Full Phase 1 local persistence, hydration gate, corrupted-snapshot fallback, and Recovery Center timeline + snapshot comparison.
- Full Phase 2 Supabase schema, RLS policies, atomic RPCs, Auth UI, Sync Center, Device Manager, and Realtime notification handling.
- Full Phase 3 three-way merge engine, Conflict Manager UI, safe commit, stale-revision re-comparison, and isolated Simulated Local Demo Mode.

**Current Limitations:**
- Live two-device cloud sync requires configuring `.env` against a real Supabase project (automated tests use `fake-indexeddb` + mocked Supabase clients).
- Draft memo (`unsavedText`) conflicts resolve at the field level (with custom textarea editing) rather than character-level CRDT merging.
- Continuity is implemented for StateSync's own workspace architecture, not injected into arbitrary third-party websites.

---

## J. Future Roadmap

- Reusable `@statesync/sdk` drop-in React/Zustand middleware for any SaaS app.
- Live two-device Supabase end-to-end Cypress/Playwright test suite.
- Character-level or paragraph-level diff/merge for long-form memo fields.
- Multi-workspace switcher and team collaborator invitations UI (backed by existing `workspace_members` table).

---

## K. 30-Second Elevator Pitch

> "Web apps have become our primary workspaces, yet a single browser crash, refresh, or device switch still wipes out unsaved work — and basic cloud sync silently overwrites concurrent edits. **StateSync** is a local-first continuity engine that automatically snapshots your complete operational workspace to IndexedDB, recovers unfinished sessions without losing history, syncs safely across devices via Supabase with atomic revision locking, and uses a three-way field-level merge engine so independent edits merge automatically while genuine conflicts are resolved by the user."

---

## L. 2-Minute Technical Explanation

> "StateSync is built in three cleanly separated layers.
> First, our **Local Persistence Layer** subscribes to Zustand workspace mutations behind a startup hydration gate. After 650ms of inactivity — or on `visibilitychange`, `pagehide`, and `offline` events — it validates the operational state schema, computes a canonical SHA-256 hash, and writes atomically to IndexedDB via Dexie across `snapshots`, `pendingSyncQueue`, and `sessionMetadata`.
> Second, our **Cloud Sync Layer** processes the user-scoped `pendingSyncQueue` in ascending revision order through a PostgreSQL `upload_workspace_snapshot` RPC that locks the workspace row with `FOR UPDATE`, verifies membership via `auth.uid()`, enforces idempotency, and atomically rejects stale `base_revision` writes. Supabase Realtime notifies other devices without ever overwriting active unsaved work.
> Third, when a revision conflict occurs, our **Three-Way Merge Engine** compares Base, Local, and Remote snapshots field-by-field — and by stable ID for widgets and checklists. Independent edits auto-merge, delete-vs-modify conflicts are preserved, and the user resolves any overlapping fields in Conflict Manager with a schema-validated preview before committing a new revision."

---

## M. 3–4 Minute Live Demonstration Script

### Pre-Demo Checklist
- [ ] Run `npm run dev` (or `npm run preview`) and open in a clean browser profile.
- [ ] Verify top bar shows `Saved on this device` and `Local Only` (or `Synced to Cloud` if live Supabase `.env` is configured).
- [ ] Keep **Demo Mode** toggled on for the local/offline walkthrough (clearly noting simulated remote data).

### ACT 1 — The Problem (45s)
1. On **Workspace**, point out realistic in-progress operational work: edit the **Workspace Title** (`"Q4 Launch — Board Review"`), change **Monthly Active Users** to `65000`, toggle a rollout checklist item, type a note in the **Draft Memo**, and select a widget to change its accent color in the **Widget Inspector**.
2. Ask: *"In most web apps, if the browser refreshes or crashes right now, all of this operational context is gone."*

### ACT 2 — StateSync Saves & Recovers Locally (60s)
1. Point to the top bar: **Saved on this device · #N** (and open **Sync Center** briefly to highlight *"Saved on this device"* vs *"Synced across your devices"*).
2. **Refresh the browser (`Cmd+R` / `F5`).**
3. Point to the **Previous Session Ready to Resume** banner — note that default data did *not* overwrite saved state.
4. Click **Inspect** to show the validated JSON snapshot, then click **Restore Workspace**. Show the exact title, calculator values, checklist, draft memo, and widget customization restored, plus the `"Your previous session was recovered."` confirmation.
5. Open **Recovery Center** to show the **Snapshot Timeline** and **Compare Snapshots** diff table.

### ACT 3 — Multiple Devices Disagree (90s)
1. Click **Simulate Conflict** in the **Simulated Local Demo** bar (explaining clearly that this uses a simulated Tablet snapshot against the real three-way merge engine).
2. In **Conflict Manager**, highlight the plain-English summary:
   - **Automatically Merged Changes:** Workflow stage (`review`), MAU (`+15,000`), Avg. Monthly Plan (`+$25`), and widget accent (`emerald`) were all merged automatically without bothering the user!
   - **Needs Your Decision:** Only the overlapping **Workspace Title** and **Draft Memo** edits require user resolution.
3. Resolve the Title with **Keep Local** (or **Custom Value**), resolve the Memo with **Custom Value**, click **Preview Merged Result** to show the validated schema, and click **Commit Merged Workspace**.
4. Return to **Recovery Center** to show that the merged state was saved as a new monotonic revision while all previous snapshots remain intact.

### ACT 4 — The Result (25s)
- Summarize: *"Whether a user hits refresh, goes offline on a flight, or switches between laptop and tablet, StateSync preserves their exact operational state and merges concurrent work without silent data loss."*

### Fallback Recovery Plan (If Live Cloud Demo Fails)
- If Wi-Fi drops or Supabase is unavailable during a live two-device demo:
  1. Point out that StateSync **gracefully degrades** — edits continue saving locally to IndexedDB (`Offline` + `Waiting to Sync` badge) with zero errors or data loss.
  2. Immediately toggle **Demo Mode** (when signed out) or use an existing local snapshot in **Recovery Center** and **Conflict Manager → Try Simulated Conflict** to complete Acts 2 & 3 reliably offline.

---

## N. Likely Evaluator Questions & Concise Answers

1. **Q: Does StateSync work on any arbitrary website?**
   *A:* No — the current hackathon build demonstrates the continuity architecture within its own React/Zustand workspace application. Packaging the persistence, sync, and merge engine as a drop-in SDK is on our post-hackathon roadmap.
2. **Q: How do you prevent last-write-wins data loss when two devices are offline?**
   *A:* Every upload submits its `syncedServerRevision` as `base_revision`. Our PostgreSQL RPC locks the workspace row (`FOR UPDATE`) and atomically rejects any write where `current_revision <> base_revision`, preserving the local snapshot and routing both versions into our three-way merge engine.
3. **Q: What happens if the browser crashes mid-upload or saves a corrupted snapshot?**
   *A:* Stranded `'processing'` queue items are recovered to `'pending'` on next launch and deduplicated by the server's idempotent unique key. On read, `validateSnapshotRecord()` skips corrupted or unsupported-schema records and falls back to the last known valid snapshot.
4. **Q: What happens when one user logs out and another user logs into the same browser?**
   *A:* Logging out never deletes local IndexedDB snapshots, and queue uploads filter strictly by `item.userId === currentUser.id`, so one account's local edits are never leaked or uploaded into another account.
5. **Q: Are your cloud sync tests against live Supabase?**
   *A:* Our 32 automated tests verify persistence, sync queue, conflict detection, and three-way merging using `fake-indexeddb` and mocked Supabase RPCs. Live two-device verification runs against a real Supabase project once `.env` is configured using our included SQL migrations.
