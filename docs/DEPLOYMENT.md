# Deploy to GitHub Pages

The app is a static Vite build, so GitHub Pages can host it directly. The only optional backend is the approved family sync described in [`FAMILY_SYNC.md`](./FAMILY_SYNC.md): it stores per-day configuration and real progress in Supabase, never album media, PIN, audio preferences or demo evidence. Without its two public variables the deployed app stays fully local/offline.

A GitHub Actions workflow builds `dist/` with `npm ci` and publishes it with the official Pages actions. The 236 final MP3 files live under `public/assets/audio/final/` and are copied into `dist/` like the artwork; they follow the same `VITE_BASE_PATH` as every other static asset. Publication of this audio is an owner decision with contractual review of the ElevenLabs provenance still pending; it is not a claim of provider approval.

Nothing in the repository was committed, pushed, authenticated or deployed for this setup.

## Quick path

1. Run the local Pages check: `npm run verify:pages -- <repository-name>`.
2. Create the GitHub repository and push the project (commands below, not executed here).
3. Open **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions**.
4. Push to `main` or run the workflow manually from **Actions**.
5. Open the URL printed by the `deploy` job and complete the HTTPS/browser checks.

## What the workflow does

`.github/workflows/deploy-pages.yml` runs on pushes to `main` or `master` and on manual dispatch.

| Step | Action | Purpose |
|------|--------|---------|
| Checkout | `actions/checkout@v7` | Reads the repository |
| Node | `actions/setup-node@v7` (Node 24, npm cache) | Reproducible toolchain |
| Install | `npm ci` | Installs exactly `package-lock.json` |
| Build | `npm run build` with `VITE_BASE_PATH=/<repository>/` | Type-checks and writes `dist/` |
| Upload | `actions/upload-pages-artifact@v5` (`path: dist`) | Packages the static site |
| Deploy | `actions/deploy-pages@v5` | Publishes the artifact to Pages |

Permissions are the minimum required: `contents: read`, `pages: write` and `id-token: write`. The `pages` concurrency group allows one deployment at a time and does not cancel a deployment already in progress.

Action majors were checked against their latest releases on 2026-11-27. Review them when GitHub announces a new major.

## Optional family sync variables

The workflow reads two **repository Variables**:

| Variable | Purpose |
|----------|---------|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public publishable/anon key |

Configure them under **Settings → Secrets and variables → Actions → Variables**.
They are Variables, not Secrets, because Vite embeds them in the public static
bundle. Never add a `service_role` key, a secret key or a password there.

Leave both unset to deploy the local/offline app. The family panel then reports
"No configurado" and nothing leaves the device. The full manual Supabase setup,
migration, security checks and rollback are in [`FAMILY_SYNC.md`](./FAMILY_SYNC.md).

### First real connection on the deployed site

Use the real family account from the deployed HTTPS URL, never a test account or
values written into the repository.

1. **Source device:** open the family panel and sign in. With real local data and
   an empty cloud, the app requests the optional JSON backup and creates the row
   automatically. Confirm **Sincronizado**; there is no import button to press.
2. **Second device:** sign in with the same account. The app pulls, stores and
   merges automatically; do not recover or import manually. Confirm the
   configured hints and stars are present and the UI updates without a reload.
3. **Offline/reconnect:** change a hint or earn a star with the network off,
   confirm **Sin conexión** keeps it across a reload, reconnect and wait for
   **Sincronizado**.
4. **Conflict:** change the same day differently on both devices, reconnect and
   resolve it explicitly with **Usar local** / **Usar remoto**.
5. **Pending:** the `anon`/RLS two-account check needs a second Supabase account
   and dashboard access. It was not executed here; follow
   [`QA_FAMILY_SYNC.md`](./QA_FAMILY_SYNC.md).

The JSON backup is optional and contains private configuration, including the
parental PIN hash (never plain text). It is downloaded locally and is never
uploaded to Supabase; keep it out of the repository, issues and chat.

## Base path and repository renames

GitHub Pages project sites are served from `https://<owner>.github.io/<repository>/`, so asset URLs must include the repository segment.

| Situation | Build base | Action needed |
|-----------|------------|---------------|
| Project site, default setup | `/<repository>/` from `github.event.repository.name` | None |
| Repository renamed | New `/<repository>/` is derived automatically | None; the Pages URL and local bookmark change |
| User/organization site (`<owner>.github.io`) | `/` | Set `VITE_BASE_PATH: /` on the build step |
| Custom domain | `/` | Set `VITE_BASE_PATH: /` on the build step |
| Local development or portable build | `./` when `VITE_BASE_PATH` is unset | None |

`vite.config.ts` normalises the value, so `my-repo`, `/my-repo` and `/my-repo/` all produce `/my-repo/`. The public asset resolver already uses `import.meta.env.BASE_URL`, so artwork and the 236 MP3 files under `public/` follow the same base.

To override the base for a non-project site, edit the build step:

```yaml
      - name: Build static site
        run: npm run build
        env:
          VITE_BASE_PATH: /
```

## First-time repository setup

These commands are documentation only; they were not run in this session. Replace `<owner>` and `<repository>`.

```bash
cd /path/to/calendario_adviento
git add .
git commit -m "chore: initial project import"
git branch -M main
git remote add origin git@github.com:<owner>/<repository>.git
git push -u origin main
```

Use HTTPS remote URLs with a credential helper or SSH keys according to your account setup. Do not commit `dist/`, `node_modules/` or `test/.build/`; they are already git-ignored. The workflow builds them in CI.

After the repository exists, enable Pages:

1. Open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Open **Actions → Deploy to GitHub Pages** and run the workflow, or push a new commit.

If the first push happened before Pages was enabled, the build and artifact upload can succeed while the deploy job fails. Enable Pages, then re-run the workflow; no code change is needed.

No `gh auth`, repository creation, commit, push or deployment is part of this task.

## HTTPS and browser capability checks

GitHub Pages serves `*.github.io` over HTTPS and offers **Enforce HTTPS** in **Settings → Pages** once the certificate is ready. A custom domain needs its DNS records and certificate first. HTTPS matters here because the app uses browser APIs that require a secure context:

| Capability | Used by | Expected on Pages |
|------------|---------|-------------------|
| Web Crypto `crypto.subtle` (PBKDF2-SHA-256) | Parental PIN creation and verification | Available; PIN setup works |
| `getUserMedia` / `MediaRecorder` | Day 7 recording, album photo capture | Available; the browser prompts for permission |
| IndexedDB | Private album metadata and blobs | Available; album save and reload work |
| `navigator.storage.persist()` | Storage durability request | May be unsupported or denied; the album reports it |
| Web Audio API | Music, voice and effects | Available after a user gesture |

`http://localhost` is also a secure context, so local checks behave like production. A plain `http://` deployment is not supported for camera or PIN features.

Run this in the browser console on the deployed page:

```js
({
  secureContext: window.isSecureContext,
  crypto: Boolean(window.crypto?.subtle),
  camera: Boolean(navigator.mediaDevices?.getUserMedia),
  mediaRecorder: typeof MediaRecorder !== 'undefined',
  indexedDb: Boolean(window.indexedDB),
  persistentStorage: Boolean(navigator.storage?.persist),
})
```

`secureContext`, `crypto`, `camera`, `mediaRecorder` and `indexedDb` should be `true`. `persistentStorage` may be `false`; that is a best-effort capability.

Then verify the real flows:

1. Open **Zona de adultos**, create a PIN and reload. The PIN must still unlock; this proves Web Crypto and `localStorage`.
2. Enable the camera in the adult panel, open the album, take a photo and save it. Reload and reopen the album; this proves IndexedDB.
3. Open day 7 with recording enabled and confirm the camera/microphone prompt, preview and cleanup after leaving.
4. Deny the camera permission once and confirm the mission and album import still work.
5. Check that the padlock is present and that the browser makes no application network requests beyond loading the static assets.

Browser storage is scoped by origin (scheme + host), not by path. Renaming the repository keeps the Pages origin and the existing progress/album. Moving to another owner or a custom domain creates a new origin with empty storage. Two copies of the app served from different repositories under the same `*.github.io` owner share the same origin, so run a single copy per owner if the data must stay separate.

## Local verification

```bash
npm ci
npm run verify:pages -- <repository-name>
npm run build
npm test
npm run lint
```

`npm run verify:pages` builds with the Pages base, serves `dist/` under `/<repository>/` with a temporary local HTTP server and requests the page plus every local asset referenced by `index.html`. It also reads `src/domain/publishedAudioAssets.ts` and checks that `dist/` contains exactly the 236 declared MP3 files, that all 236 URLs return 200, and that no ZIP, manifest or package README is present. It exits non-zero if a reference escapes the base or returns a non-200 status. Without an argument it uses the project folder name.

`npm run build` without `VITE_BASE_PATH` keeps the relative base and still works for local preview. `npm test` and `npm run lint` are independent of the deployment. To preview the exact Pages artifact after the check, run `VITE_BASE_PATH=/<repository>/ npm run preview` and open the printed sub-path.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Blank page, assets return 404 | Build base does not match the Pages path | Run `npm run verify:pages -- <repository>`; check the `VITE_BASE_PATH` value in the workflow |
| Some audio cues stay silent | One MP3 failed to load or the key is missing | Check the failing `assets/audio/final/...` URL returns 200; the game stays playable, so this is not a blocking failure |
| Deploy job fails with a Pages error | Pages source is not GitHub Actions | Set **Settings → Pages → Source** to **GitHub Actions** and re-run |
| Deploy fails with a permission error | Organization policy blocks the token permissions | Allow Pages deployment/read-write workflow permissions for the repository |
| Camera prompt never appears | Not a secure context, or permission already denied | Use the HTTPS Pages URL; reset the site permission in the browser settings |
| PIN cannot be created | `crypto.subtle` unavailable | Confirm `window.isSecureContext` and the HTTPS URL |
| Album is empty after a redeploy | Different origin, browser or cleared storage | Use the same origin and browser; export the album before clearing data |
| Old site still shown | Deployment still running or browser cache | Check the latest Actions run, then hard-refresh |

No `.nojekyll` file is needed: the Actions artifact deployment does not run Jekyll. No `404.html` fallback is needed today because the app has no client-side router; add one only if routing is introduced.

## Checklist

- [ ] Repository pushed with `dist/`, `node_modules/` and `test/.build/` excluded.
- [ ] Pages source set to **GitHub Actions**.
- [ ] Workflow run is green and the `deploy` job prints the site URL.
- [ ] `npm run verify:pages -- <repository>` passes locally, including 236 MP3 files and no published ZIP/manifest.
- [ ] The published audio decision is recorded as owner-authorized with contractual review pending; no provider approval is claimed.
- [ ] `npm run build`, `npm test` and `npm run lint` pass locally.
- [ ] HTTPS padlock is present and **Enforce HTTPS** is enabled when available.
- [ ] PIN, album save and camera flows work on the deployed URL.
- [ ] Family sync Variables are configured only if the optional backend is wanted; otherwise both are unset and the panel reports "No configurado".
- [ ] If sync is enabled: the migration was applied manually, sign-ups are disabled, the single account exists, and two devices merge/conflict correctly.
- [ ] With real local data and an empty cloud, the first push happens automatically; the optional backup never blocks it, and a defaults-only device stays in **Sin datos aún**.
- [ ] Offline/reconnect preserved a local star or hint, and the real two-device protocol in [`FAMILY_SYNC.md`](./FAMILY_SYNC.md) was followed.
- [ ] The `anon`/RLS two-account check is recorded in [`QA_FAMILY_SYNC.md`](./QA_FAMILY_SYNC.md), or explicitly marked pending.
- [ ] No real Supabase URL, account email, password or backup JSON is committed or pasted into tracked files.
- [ ] No service-role key, secret key or password is present in the repository, workflow, bundle or docs.
- [ ] No private media, PIN, audio preferences, album, karaoke or demo data is sent to the backend.
