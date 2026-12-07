# StateSync — Websites That Resume Themselves

**A Local-First Workspace Continuity and Recovery Platform**

StateSync is a web application designed to preserve workspace state, recover user progress after interruptions, and provide intelligent conflict resolution. It aims to make digital workflows more reliable by ensuring that users can return to their previous workspace context instead of rebuilding everything manually.

> **Your workspace remembers where you left off.**

---

## Project Information

| Detail | Information |
|---|---|
| Project Name | StateSync |
| Project Title | Websites That Resume Themselves |
| Project ID | `snh-wd-01` |
| Track | Web Development |
| Developer | Krish Paul |
| Category | Workspace Continuity & Recovery |

---

## The Problem

Modern web applications often require users to maintain complex working contexts involving multiple inputs, configurations, widgets, drafts, and ongoing tasks.

However, this context can be lost when:

- A browser page is refreshed or interrupted.
- A user accidentally closes a workspace.
- An internet connection becomes unavailable.
- A user switches between devices.
- Multiple versions of workspace data are modified independently.

Traditional session persistence does not always provide reliable workspace recovery or a structured way to resolve conflicting changes.

This results in lost productivity, repeated manual work, and interrupted workflows.

## Our Solution

StateSync introduces a local-first approach to workspace continuity.

It automatically saves workspace changes, maintains historical snapshots, enables recovery after page refreshes, and provides a three-way merge engine to identify and resolve conflicting modifications.

The platform combines local persistence with a cloud synchronization architecture to establish a foundation for reliable workspace continuity.

---

## Key Features

### 1. Local-First Persistence

- Persistent workspace storage using IndexedDB.
- Dexie-powered database management.
- Automatic debounced saving.
- Monotonic revision tracking.
- Persistent workspace snapshots.
- Recovery after page refresh.
- Local data preservation even after logout.

### 2. Recovery Center

- View historical workspace snapshots.
- Inspect previous workspace states.
- Compare snapshots.
- Restore an earlier workspace state as a new revision.
- Recover previously saved workspace context.

### 3. Intelligent Conflict Resolution

StateSync implements a three-way merge approach using:

- Base: The original shared state.
- Local: The user's current changes.
- Remote: The other version of the workspace.

The merge engine can:

- Automatically merge independent changes.
- Identify identical concurrent changes.
- Detect conflicting modifications.
- Identify structural and delete-modify conflicts.
- Provide manual resolution options.
- Preserve changes rather than silently overwriting them.

Available resolution options include:

- Keep Local
- Keep Remote
- Custom Value

### 4. Sync Center

- Pending synchronization queue.
- Ordered snapshot uploads.
- Retry handling.
- Revision validation.
- Cloud snapshot download and restore architecture.
- Realtime update notifications.

### 5. Device Manager

Provides an interface for managing workspace device sessions and supports the platform's cross-device continuity architecture.

### 6. Demo Mode

StateSync includes a clearly labelled Simulated Local Demo Mode.

It allows users to explore:

- Workspace persistence.
- Recovery workflows.
- Snapshot history.
- Conflict detection.
- Automatic merging.
- Manual conflict resolution.

Simulated remote changes are explicitly identified as simulations.

---

## System Architecture

StateSync follows a local-first architecture in which local persistence is the primary foundation for workspace recovery.

### High-Level Architecture

```mermaid
flowchart TD
    A[User Interaction] --> B[React + TypeScript Frontend]
    B --> C[Zustand State Management]
    C --> D[Local Persistence Layer]
    D --> E[Dexie + IndexedDB]
    E --> F[Snapshot and Revision Management]
    F --> G[Pending Sync Queue]
    G --> H[Supabase Backend]
    H --> I[PostgreSQL Database]

    H --> J[Supabase Authentication]
    H --> K[Supabase Realtime]
    H --> L[Row Level Security]
```

### Workspace Recovery Workflow

```mermaid
flowchart TD
    A[User Updates Workspace] --> B[Zustand State Update]
    B --> C[Debounced Autosave]
    C --> D[IndexedDB Snapshot]
    D --> E[Revision Updated]
    E --> F{Page Refreshed?}
    F -->|Yes| G[Recovery Detection]
    F -->|No| H[Continue Working]
    G --> I[Restore Previous Workspace]
    I --> H
```

### Conflict Resolution Workflow

```mermaid
flowchart TD
    A[Base Snapshot] --> D[Three-Way Merge Engine]
    B[Local Changes] --> D
    C[Remote Changes] --> D
    D --> E{Conflict Detected?}
    E -->|No| F[Automatic Merge]
    E -->|Yes| G[Manual Resolution]
    G --> H[Keep Local / Keep Remote / Custom Value]
    F --> I[Preview Resolved State]
    H --> I
    I --> J[Commit New Workspace Revision]
```

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| UI Components | shadcn-style components |
| State Management | Zustand |
| Local Database | IndexedDB |
| Local Database Wrapper | Dexie |
| Backend Services | Supabase |
| Cloud Database | PostgreSQL |
| Authentication | Supabase Auth |
| Realtime Communication | Supabase Realtime |
| Authorization | Row Level Security |
| Deployment Configuration | Vercel |

---

## Web Development Implementation

### Frontend

The frontend is developed using React and TypeScript, with Vite providing the development and build environment.

Zustand manages application state, while Tailwind CSS and reusable UI components provide the interface.

### Backend

Supabase provides the backend infrastructure for authentication, database operations, and realtime notifications.

### Database Design

StateSync uses two persistence layers:

**Local Database — IndexedDB**

Managed through Dexie, it stores workspace snapshots, session metadata, and pending synchronization records.

**Cloud Database — PostgreSQL**

Managed through Supabase, it supports workspace management, membership, device sessions, and snapshot storage.

The implemented database architecture includes:

- `workspaces`
- `workspace_members`
- `device_sessions`
- `workspace_snapshots`

### Authentication and Authorization

- Supabase email/password authentication.
- Session restoration.
- User-scoped data access.
- Row Level Security policies.
- Account-level separation.
- Local workspace data preservation during logout.

### Performance and Reliability

The implementation incorporates several reliability-oriented mechanisms:

- 650 ms debounced autosave.
- Local IndexedDB persistence.
- Revision-based state tracking.
- Queue-based synchronization.
- Retry handling for failed uploads.
- Realtime event deduplication.
- Snapshot validation.
- Stale revision detection.
- Field-level conflict resolution.

---

## Getting Started

Follow these steps to run the project locally.

### Prerequisites

- Node.js
- npm
- Git
- A Supabase project (required for cloud functionality)

### 1. Clone the Repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
```

```bash
cd <YOUR_PROJECT_DIRECTORY>
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env` file in the project root.

Use your Supabase project credentials:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_or_publishable_key
```

Use the variable names expected by the project's Supabase client configuration if they differ.

**Security note:** Never expose a Supabase service-role key in frontend environment variables or commit secrets to GitHub.

### 4. Configure Supabase

To enable cloud functionality:

1. Create a Supabase project.
2. Configure Email Authentication.
3. Apply the SQL migrations included in the project.
4. Verify Row Level Security policies.
5. Configure the required environment variables.

The database migrations include:

- `001_statesync_schema.sql`
- `002_rls_and_rpc.sql`

### 5. Start the Development Server

```bash
npm run dev
```

Open the local URL printed by Vite in your terminal.

*Note: The commands above assume the standard npm/Vite scripts are present in the project's `package.json`.*

---

## Demo Guide

The recommended demonstration flow is:

| Step | Demonstration |
|---|---|
| 1 | Open the StateSync Workspace |
| 2 | Modify workspace content and configurations |
| 3 | Demonstrate automatic local saving |
| 4 | Refresh the page |
| 5 | Recover the previous workspace state |
| 6 | Open Recovery Center and inspect snapshots |
| 7 | Open Conflict Manager |
| 8 | Introduce a simulated remote change |
| 9 | Demonstrate automatic merging |
| 10 | Resolve a conflicting change manually |
| 11 | Preview and commit the resolved state |
| 12 | Explore Sync Center and Device Manager |

**Demo Mode:** Remote changes in the current demonstration are simulated. The local persistence and merge engine are exercised by the application.

---

## Security Considerations

Security and data isolation are important parts of StateSync's architecture.

The implementation includes:

- Supabase authentication.
- Row Level Security policies.
- User-scoped database access.
- Workspace membership checks.
- Separation between demo mode and authenticated accounts.
- Snapshot validation.
- Secure handling of synchronization failures.

Sensitive backend credentials must remain outside the frontend application.

---

## Current Implementation Status

| Component | Status |
|---|---|
| React + TypeScript Workspace | Implemented |
| Local Persistence | Implemented |
| Automatic Workspace Saving | Implemented |
| Snapshot Management | Implemented |
| Recovery Center | Implemented |
| Three-Way Merge Engine | Implemented |
| Conflict Manager | Implemented |
| Sync Queue Architecture | Implemented |
| Supabase Authentication Integration | Implemented |
| Supabase Database Architecture | Implemented |
| Supabase Realtime Integration | Implemented |
| Device Manager Interface | Implemented |
| Demo Mode | Implemented |
| Vercel Deployment Configuration | Prepared |
| Live Two-Device Cloud Sync Verification | Pending |

The project has passed its reported automated test suite, lint checks, and production build checks.

### Known Limitations

- Live synchronization between two independently authenticated devices has not yet been verified.
- Remote changes in Demo Mode are simulated.
- Conflict resolution for text fields currently operates at the field level rather than character-level CRDT or operational-transform merging.
- The application currently demonstrates continuity within its own workspace rather than restoring arbitrary third-party websites.
- Vercel deployment configuration is prepared, but deployment should not be considered complete until a live deployment is performed and verified.

---

## Future Scope

Potential future improvements include:

- Verified cross-device synchronization.
- More advanced offline synchronization.
- Character-level collaborative conflict resolution.
- CRDT-based collaboration.
- Browser extension integration.
- Support for additional workspace types.
- More advanced recovery and version comparison.
- Expanded integrations with third-party web applications.

---

## Why StateSync?

StateSync focuses on an important but often overlooked aspect of web application usability: **continuity of user work**.

Instead of treating a browser refresh or interrupted session as the end of a workflow, StateSync provides a structured approach to preserving, recovering, and reconciling workspace state.

Its combination of local-first persistence, snapshot-based recovery, and intelligent conflict resolution creates a foundation for more resilient web experiences.

---

## Developer

**Krish Paul**

B.Tech — Computer Science and Engineering (Data Science)

Manipal University Jaipur

**Hackathon Project ID:** `snh-wd-01`

---

<p align="center">
  <strong>StateSync — Websites That Resume Themselves.</strong>
  <br/>
  Your workspace remembers where you left off.
</p>
