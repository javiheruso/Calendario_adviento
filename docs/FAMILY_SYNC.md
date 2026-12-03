# Family sync (optional)

This document describes the approved, optional family sync for the Advent
calendar. It is the only backend feature in the project. The app remains fully
local and offline when the two public environment variables are missing or when
nobody is signed in.

The owner authorised this architecture change in conversation. Actual Supabase
project creation, account creation and migration execution are manual owner
steps and are not performed by this repository or by the app.

## Scope

Only two kinds of data are synchronised:

| Synced | Never synced |
|--------|--------------|
| Per-day hints (`main`, `location`) | Parental PIN and PIN hash |
| Per-day hiding spot | Camera/recording preference |
| Per-day manual unlock | Audio and karaoke preferences |
| Mission completion timestamps | Album/video/photo blobs and metadata |
| Gift/star timestamps | Karaoke instrumental and timing data |
| Hint/help reveal timestamps | Demo and adult-preview progress |
| Per-day config change timestamp | Supabase passwords and keys |

`los24regalos:v1` remains the local/offline copy and source of truth. Sync never
replaces it with a defaults snapshot and never uploads defaults-only data: the
app only pushes when it has a valid stored snapshot with real family data.

## Optional local backup

The family panel offers one optional, local-only action: **Descargar copia de
seguridad local (JSON)**. It is no longer required before the first push.

- The file is built from the stored `los24regalos:v1` state, read through the
  same validated loader as the app, not from in-memory defaults. If the stored
  snapshot is missing, corrupt or incomplete, the action refuses to export and
  explains why.
- The document contains `format`, `backupVersion`, `createdAt`, the storage key,
  the schema version, a privacy block and the full local `payload` (config and
  progress). It is pretty-printed JSON so it can be inspected without tools.
- The parental PIN is already part of the local snapshot as a salted PBKDF2
  record, never as plain text. It is therefore included for a faithful,
  restorable backup, and the document flags it in `privacy.containsParentalPin`.
  The panel warns that the file contains private configuration (hints, hiding
  spots and the PIN hash) and must be kept private.
- The file is local. It is never uploaded to Supabase, never written to
  `los24regalos:sync:v1`, never added to the album and never sent to any other
  service. Downloading it does not change state, demo/preview progress, stars or
  browser storage.
- The database/album export is a different feature and does not include the
  config/progress snapshot; this JSON backup does not include album media,
  karaoke data or audio preferences.

## Automatic first push

When the cloud row is empty and the stored local snapshot is valid and carries
real family data (at least one configured day or one progress timestamp), the app
requests the optional local backup automatically and then creates the row through
the existing revision/CAS RPC. The backup is best effort:

- the download request is attempted once and recorded in
  `los24regalos:sync:v1` (`firstPushBackupAt`) only to avoid repeating it;
- a blocked, unavailable or failed download is ignored and the first push still
  runs;
- a defaults-only local snapshot (no configured day and no progress) never
  creates a row and never enters a retry loop; it waits for a real local change.

The UI never claims that the backup file finished saving. A real file on disk
cannot be verified by a browser, so the backup stays an optional adult action
and never gates sync.

## Data model

One row per authenticated user:

```sql
create table public.family_sync (
  user_id uuid primary key references auth.users (id) on delete cascade,
  snapshot jsonb not null,
  revision bigint not null default 1,
  updated_at timestamptz not null default now()
);
```

`snapshot` is a versioned projection:

```json
{
  "schemaVersion": 1,
  "days": {
    "1": {
      "hints": { "main": "...", "location": null },
      "hidingSpot": "...",
      "manuallyUnlocked": false,
      "updatedAt": "2026-12-02T09:00:00.000Z"
    }
  },
  "progress": {
    "1": {
      "missionCompletedAt": null,
      "giftFoundAt": null,
      "hintRevealedAt": null,
      "locationHintRevealedAt": null
    }
  }
}
```

The parental block is absent by construction. The client metadata lives under
`los24regalos:sync:v1` and stores the last synced revision, the base snapshot
used for three-way merges, local per-day config timestamps and unresolved
conflicts. It never stores credentials.

## Merge rules

The pure rules live in `src/domain/sync.ts`:

- Progress is merged per timestamp. A non-null star or revealed hint always
  wins over null, and two non-null values keep the earlier timestamp. A saved
  star or hint is therefore never lost.
- Configuration is merged per day:
  - If the day is unchanged from the base, the other side wins.
  - If only local changed, local wins.
  - If only remote changed, remote wins.
  - If both changed to the same value, either is accepted.
  - If both changed differently, the day becomes an explicit conflict. Nothing
    is overwritten silently.
- On the first connection (no base), a configured remote day always wins over a
  local default. If both sides are configured differently, it is a conflict.
- A conflict is persisted in the adult panel together with the **real remote
  snapshot** used as the base. The adult chooses **Usar local** or **Usar
  remoto** for each day; only that day changes, and non-conflicting local-only
  days are left intact. "Use local" reads the current local day at resolution
  time, not the stale copy captured when the conflict was detected.
- While any conflict remains unresolved, sync attempts are blocked. Advancing
  the base therefore cannot mask a pending conflict or push an unresolved day.
- The sync attempt re-reads the current local snapshot after every await. A star
  or config edit made while the remote read or push is in flight is merged back
  locally. If the local state changed after the push was sent, the pushed
  snapshot becomes the new base and the local change stays `pending`/dirty for
  the next sync instead of being cleared.

## Concurrency

The migration in `supabase/migrations/20261202000000_family_sync.sql` creates a
`SECURITY INVOKER` RPC:

```sql
public.family_sync_apply(expected_revision bigint, next_snapshot jsonb)
```

It locks the user's row with `SELECT ... FOR UPDATE`, compares `revision` with
`expected_revision`, and performs the insert or update atomically. A mismatch
raises SQLSTATE `40001` with the message `revision_conflict`. The client treats
that as a normal concurrent update: it re-reads the row, merges again and
retries once.

The function uses the caller's RLS context. It is not `SECURITY DEFINER`, does
not bypass RLS and does not run as the table owner. `anon` is revoked;
`authenticated` receives only the specific table and function grants.

## RLS and security notes

- RLS is enabled and forced on `public.family_sync`.
- Select/insert/update/delete policies all require `auth.uid() = user_id`.
- The app reads its own row and writes through the RPC. Direct table writes are
  still limited by the same own-row policies.
- The browser only reads `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_PUBLISHABLE_KEY`. It never reads a service-role or secret key.
  Keys beginning with `sb_secret_` and JWTs with a `service_role` claim are
  rejected before the client is created.
- Sign-out uses `scope: 'local'`: it clears only this device's session, works
  without network, and never revokes the other phone's session. The local sync
  metadata is reset on sign-out and when a different Supabase user signs in, so
  one account's base revision or conflicts cannot leak into another.
- No password or key is stored outside Supabase Auth. The sign-in form clears
  the password field after submit and never persists it.
- The parental PIN stays strictly local. It is a household deterrent, not a
  Supabase permission, and it neither grants nor denies remote access.
- The app never creates users or tables and never runs SQL remotely.

## Configuration

### Local development

Copy `.env.example` to `.env.local` and fill the two placeholders:

```bash
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable-or-anon-key>
```

`.env.local` is git-ignored. Leave the variables empty to test the local/offline
path; the family panel shows "No configurado".

### GitHub Actions Variables

In the repository, open **Settings → Secrets and variables → Actions →
Variables** and add:

| Variable | Value |
|----------|-------|
| `VITE_SUPABASE_URL` | The Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The publishable/anon key |

Use **Variables**, not **Secrets**, because Vite embeds these values in the
public static bundle. The deployment workflow
(`.github/workflows/deploy-pages.yml`) passes them to `npm run build` and keeps
the existing GitHub Pages deployment and base path.

## Manual Supabase steps (owner)

1. Create a Supabase project.
2. Open the SQL editor and run the whole migration file
   `supabase/migrations/20261202000000_family_sync.sql` once. It is idempotent
   for the table/policies/function definitions it owns.
3. In **Authentication → Providers**, keep email/password enabled.
4. In **Authentication → Settings**, disable public sign-ups.
5. Create the single family account manually in **Authentication → Users** and
   confirm its email if the project requires confirmation. The app has no
   registration screen.
6. Copy the project URL and the publishable/anon key into the two GitHub Actions
   Variables or the local `.env.local`.
7. Deploy the Pages site and open the family panel to sign in.

The migration, table, user and policies are not created by the application or
by this repository.

## First connection and offline behaviour

- Remote empty and local valid with real data: the app requests the optional
  local backup and creates the row automatically through the revision RPC. A
  blocked or failed download never stops the first push.
- Remote empty and local valid but defaults-only: no row is created and no retry
  loop starts. The app waits for a real hint, hiding spot or progress change.
- Remote exists: the app pulls and merges automatically. A configured remote hint
  is never replaced by a local default.
- Local missing and remote with real data: a new device recovers the remote
  snapshot automatically, stores it locally and updates the UI without a reload.
  No manual recovery step is required.
- Local missing and remote empty (or a row holding only defaults): the app keeps a
  simple empty state and never seeds defaults into the cloud or the device.
- Local corrupt/unknown/incomplete: auto-sync stops before any remote read or
  write. The panel shows `needs-recovery`, and only there may an adult use
  **Recuperar desde la nube** as a safe recovery action. That action never
  uploads defaults and never modifies the remote row. If the remote is also
  empty, the panel says there is nothing to recover.
- Persisted conflicts never override local validity: if the stored local snapshot
  is missing or invalid, the panel shows `needs-recovery` and hides the per-day
  resolution controls. Defaults can never resolve a day, merge or push
  non-conflicting remote configuration until the adult recovers a valid local
  copy.
- Local saves happen first. A remote write is attempted only after the local
  write succeeds.
- Unsynced local changes are derived from `los24regalos:sync:v1` (base snapshot)
  plus the current local snapshot after a reload. They survive closing the app
  and retry on `online`, `focus`, `visibilitychange` and `pageshow` with a
  four-second debounce. The child flow never waits for the network.
- Demo and adult preview never run sync: the hook is disabled and both local
  application and remote writes stop before touching data.
- The panel shows the current state (Sincronizado, Sincronizando, Sin conexión,
  Cambios pendientes, Error de conexión, Conflicto, Sin datos aún) and the last
  successful sync. **Sincronizar ahora** remains an optional discreet retry;
  normal operation never requires it.

## Real family account protocol

The real Supabase project, account and second device are owner steps; none of
them is performed by this repository, by the app or by remote SQL. Do not paste
real Supabase values, emails or passwords into tracked files.

### Roles and sequence

1. **Source device (first).** Use the real family account, not a test account.
   Sign in from the family panel. The app requests the optional local backup and
   creates the remote row automatically; wait for **Sincronizado** before touching
   the second device. There is no import button to press.
2. **Second device.** Open the same site with the same family account. The app
   pulls, stores and merges the remote snapshot automatically; do not recover or
   import manually. A configured remote day must win over an untouched local
   default. Earn or reveal nothing new until the first pull reports
   **Sincronizado**.
3. **Offline/reconnect.** On either device, disable the network, change one
   hint or earn one star, and confirm the local change survives and the panel
   reports **Sin conexión**. Reconnect and confirm the automatic retry reaches
   **Sincronizado** without losing the star.
4. **Conflict check.** Change the same day's hint differently on both devices
   while one is offline, reconnect, and confirm the explicit per-day conflict
   appears. Resolve one day with **Usar local** and one with **Usar remoto**,
   and verify only those days changed.
5. **Backup privacy.** Confirm no JSON backup, PIN, password or key appears in
   Supabase storage, the album or the repository.

### Pending remote verification (two accounts)

The required `anon`/RLS check still needs a second Supabase account and manual
dashboard access: with the publishable key but no session, reads and writes must
fail; account A must never read or write account B's row; the
`family_sync_apply` RPC must stay `SECURITY INVOKER` and honour the revision
check. These checks were **not** executed in this repository. Record the result
in `docs/QA_FAMILY_SYNC.md` before claiming remote verification.

## Verification performed in this repository

- `npm run lint`
- `npm test` (includes pure merge/projection/metadata tests, the pure sync
  engine with automatic first push, defaults-only no-data, automatic new-device
  pull, best-effort first-push backup, in-flight local changes, invalid-local
  stop and pending-conflict blocking, a multi-day first-connection conflict
  regression, pending-work derivation after a reload, `sb_secret_` rejection,
  per-user metadata isolation, local-backup payload/privacy/filename tests, the
  optional-backup UI contract, demo/preview sync pause contracts, and source
  contracts for local-scope sign-out, the RPC, public env variables and the RLS
  migration)
- `npm run build`
- `npm run verify:pages`
- `git diff --check`

Remote checks still require an owner with dashboard/credentials access: apply
the migration, disable sign-ups, create the account, configure the variables,
sign in from two devices and confirm the conflict/resolution flow with real
rows. Those steps are intentionally blocked here.

## Rollback

1. Revert the deployment to a commit without the sync UI, or clear the two
   GitHub Actions Variables. The app then starts in "No configurado" mode and
   keeps using `los24regalos:v1` locally.
2. Optionally remove the sync metadata from a device:
   `localStorage.removeItem('los24regalos:sync:v1')`. This does not touch the
   child snapshot.
3. In Supabase, drop the function and table when the feature is retired:

   ```sql
   drop function if exists public.family_sync_apply(bigint, jsonb);
   drop table if exists public.family_sync;
   ```

4. Deleting the Supabase user cascades to its sync row. Deleting `dist/` or the
   local sync metadata never deletes the local child progress.
