# Family sync QA (manual, optional)

This checklist covers the optional Supabase family sync. It is manual because
the owner's real account, the remote migration and two devices are required. No
real Supabase project URL, account email, password, key or backup JSON belongs in
this file or anywhere in the repository.

Automated coverage already runs in `npm test` (projection/merge, automatic first
push, defaults-only no-data, automatic new-device pull, best-effort backup,
invalid-local stop, conflict blocking, metadata isolation, pending-work after a
reload, demo/preview pause, local-backup payload/privacy and the optional-backup
UI contract). The steps below are the remote checks that the suite cannot
perform.

## Preconditions

- [ ] `npm run lint`, `npm test`, `npm run build`, `npm run verify:pages` and
      `git diff --check` pass on the deployed commit.
- [ ] The two public variables are Variables, not Secrets: `VITE_SUPABASE_URL`
      and `VITE_SUPABASE_PUBLISHABLE_KEY`. No `service_role` or `sb_secret_` key
      is present.
- [ ] The migration `supabase/migrations/20261202000000_family_sync.sql` was
      applied once manually in the SQL editor.
- [ ] Public sign-ups are disabled in the Supabase dashboard.
- [ ] The single real family account exists and its email is confirmed.
- [ ] The deploy is on HTTPS and both devices open the same site URL.

## First device (source of truth)

- [ ] Without signing in, the family panel shows the optional local backup action
      and the status **Sin sesión** (or **No configurado** if the variables are
      absent).
- [ ] Press **Descargar copia de seguridad local (JSON)**. A
      `los24regalos-backup-<date>.json` file appears in the download folder.
- [ ] Open the file and confirm `format`, `backupVersion`, `createdAt`,
      `storageKey` (`los24regalos:v1`) and a full `payload`. Confirm
      `privacy.containsParentalPin` matches the device (true only if a PIN is
      configured) and that no PIN plain text exists.
- [ ] Confirm the JSON backup is **not** in Supabase, the album or the repo.
- [ ] Sign in with the real family account. With real local data and an empty
      cloud, the app requests the optional backup and creates the row
      automatically. There is no import button.
- [ ] Wait for **Sincronizado**. Confirm the remote row contains only per-day
      config and progress: no PIN, camera/audio preference, album media, karaoke
      data or demo progress.
- [ ] Clear the local snapshot on a fresh browser profile (or a new device) with
      an empty cloud and confirm the panel reports **Sin datos aún** without
      creating a row or entering a retry loop.
- [ ] Earn no new star during this first push; existing stars must remain.

## Second device

- [ ] Sign in with the same account. The app pulls and stores the remote snapshot
      automatically; do not recover or import manually. The UI updates without a
      reload.
- [ ] Confirm configured hints and hiding spots arrive, and that a local default
      never overwrites a configured remote day.
- [ ] Confirm existing stars/hints are visible and no duplicate star appears.
- [ ] Confirm the demo and adult preview still do not sync.

## Local invalid protection and recovery

- [ ] Corrupt `los24regalos:v1` on purpose in a disposable profile. Confirm the
      panel reports **Copia local no válida** and no remote read/write happens
      automatically.
- [ ] Confirm the only recovery control in that state is the explicit
      **Recuperar desde la nube** action, and that it never uploads defaults or
      modifies the remote row.

## Offline and reconnect

- [ ] Disable the network on one device and change one hint or earn one star.
      The panel reports **Sin conexión** and the change survives a reload.
- [ ] Reload or close/reopen the app while offline. Confirm the panel still
      reports pending work derived from storage.
- [ ] Re-enable the network. The automatic retry (`online`/`focus`/
      `visibilitychange`/`pageshow`, four-second debounce) reaches
      **Sincronizado** without losing the change.
- [ ] Repeat while the app is backgrounded, then foreground it, to confirm the
      visibility/page-show retries.

## Conflicts

- [ ] Change the same day's hint differently on both devices, with at least one
      offline, then reconnect.
- [ ] Confirm the explicit per-day conflict appears with both versions and sync
      is blocked while it remains.
- [ ] Resolve one day with **Usar local** and one with **Usar remoto**. Confirm
      only those days change and non-conflicting local-only days survive.
- [ ] Confirm a star earned while the resolution is in flight is not lost.

## Pending remote security verification (anon, RLS, two accounts)

These checks require a second Supabase account and dashboard access. They are
**not executed** by this repository and must be marked done only after a real
test.

- [ ] RLS is enabled and forced, and with only the publishable key and no
      session (`anon`), select/insert/update/delete on `public.family_sync`
      fails.
- [ ] Account A can read and write only its own row; account B's row is not
      readable or writable, including through direct table calls.
- [ ] `family_sync_apply` remains `SECURITY INVOKER` and rejects a stale
      `expected_revision` with SQLSTATE `40001` / `revision_conflict`.
- [ ] Deleting the Supabase user cascades its sync row, and no other account's
      data is affected.

## Rollback check

- [ ] Clearing the two GitHub Actions Variables returns the deployed app to
      **No configurado** while keeping `los24regalos:v1` local.
- [ ] `localStorage.removeItem('los24regalos:sync:v1')` clears only sync
      metadata, not the child snapshot.
- [ ] Dropping the RPC/table (owner step) does not affect local progress.

## Result log

| Date | Device/browser | Step | Result | Notes |
|------|----------------|------|--------|-------|
|      |                |      |        |       |
