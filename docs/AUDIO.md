# Audio system: catalog, manager and preferences

The app has a reusable audio layer for music, voice and effects. The 236 reviewed MP3 files are now published as versioned static assets under `public/assets/audio/final/` and served in production through the same base path as the artwork. The owner authorized this publication even though contractual review of the ElevenLabs provenance is still pending; that is an owner decision, not a provider approval. No third-party music service, network API, backend or dependency was added, and no game depends on audio to be playable. Trasto's explicit welcome, calendar/mission/mystery music, the all-24-stars fanfare, the game cues and the six day 25 special cues all use the final files in production. The synthesized catalog remains only as a fallback if a published key is unavailable.

## Quick path

1. Open the child calendar: the new audio bar offers one silence button and one volume slider.
2. Unlock the parental panel: the **Sonido** section exposes music, voice and effects toggles, master volume, a test tone and a stop button.
3. Change a preference: it is saved under `los24regalos:audio:v1` and applied immediately.
4. Leave a mission: the mission scope stops any audio it started.
5. Replace a provisional entry: edit `src/domain/audioCatalog.ts`, not a component.

## Architecture

| File | Responsibility |
|------|----------------|
| `src/domain/audioCatalog.ts` | Central catalog for music, voice and effects. Pure data, no Web Audio or DOM |
| `src/domain/audioEvents.ts` | Semantic event ids mapped to catalog cues for moments the app already models |
| `src/domain/audioTimeline.ts` | Pure single-voice timing rules: declared windows, duplicate suppression and queue decisions |
| `src/domain/audioPreferences.ts` | Preference shape, defensive normalization, capability probe and the pure `resolveAudioMix` gain rules |
| `src/domain/missionIntro.ts` | Pure rules for the common mission-intro gate: play only when the voice is audible and bound the safety timer by the declared locution |
| `src/domain/audioPackBoundary.ts` | Mapping policy: 7 explicit unmapped rows, slot derivation, specific-before-common resolution, welcome/music-surface policy, day-24 gift rule and exact day 25 keys. Pure and path-free |
| `src/domain/publishedAudioAssets.ts` | Generated catalog of the 236 published MP3 files: `asset_key`, Pages-safe `public/`-relative path and verified duration |
| `src/audio/audioPackRuntime.ts` | Resolves semantic moments against the published catalog and plays the final MP3 through the manager |
| `src/audio/audioPackBridge.ts` | App-facing seam: final MP3 first, synthesized cue only when a published key is unavailable |
| `scripts/verify-pages-build.mjs` | Verifies the built Pages artifact: 236 MP3 files, no ZIP/manifest, every catalog URL resolves |
| `src/storage/audioPreferences.ts` | Versioned `localStorage` snapshot for device preferences |
| `src/audio/audioManager.ts` | The only Web Audio adapter: context lifecycle, playback, ducking, scopes, cleanup and fallback messages |
| `src/audio/useAudioSnapshot.ts` | React subscription to manager status and notices |
| `src/audio/MissionAudioScope.tsx` | Stops mission-scoped audio when a mission view unmounts or changes day |
| `src/audio/missionScope.ts` | Stable `mission:<day>` scope name shared by the scope wrapper and the intro gate |
| `src/components/ChildAudioBar.tsx` | Child-facing silence and volume controls |
| `src/components/AudioSettingsSection.tsx` | Accessible parental channel, volume and test controls |
| `test/audio.test.ts` | Catalog, preference, mixing, capability and storage tests |

## Catalog

`AUDIO_CATALOG` owns every cue. Entries use one of three shapes:

| Shape | Use | Current examples |
|-------|-----|------------------|
| `tones` | Provisional synthesized music and effects | `music.ambient`, `music.celebration`, `effect.bell.do`…`fa`, `effect.success`, `effect.celebration`, `effect.ui.tap` |
| `file` | Published recording or music, loaded from `public/` | None in this fallback catalog; the 236 final files live in `PUBLISHED_AUDIO_ASSETS` |
| `silent` | Placeholder where a recorded human voice will go | `voice.trasto.welcome`, `voice.trasto.celebrate` |

Rules:

- Every current entry is `provisional: true`.
- Ids keep their channel prefix: `music.*`, `voice.*`, `effect.*`.
- A silent voice entry keeps the text equivalent on screen; it never pretends to narrate.
- Provisional tones validate the pipeline. They must not be presented as final music or as a replacement for a licensed recording.
- No `file` entry is active in the fallback catalog. The 236 final MP3 files are published through `src/domain/publishedAudioAssets.ts`, each with a `public/`-relative, Pages-safe `src` and a verified duration. A decoded buffer remains authoritative at runtime.
- The package README, private manifest, per-file hashes, source notes and approval metadata are **not** published. Only the 236 audio files and the path/duration catalog are public.
- `audioEntryDurationSeconds` returns the tone span, a declared file duration or `null` for a silent placeholder. It never invents an audible length for silence.

### Event contract

`src/domain/audioEvents.ts` maps semantic events to catalog cues, so callers do not depend on a cue id:

| Event | Cue | Delivery | Backed by |
|-------|-----|----------|-----------|
| `mission.complete` | `effect.success` | effect | `App.tsx`, after a successful mission transition |
| `gift.confirmed` | `effect.celebration` | effect | `App.tsx`, after the star is saved |
| `audio.test` | `effect.success` | effect | Parental **Sonido** test button |

Only moments the code or the current specification already models are listed. Unmapped assets stay in [`AUDIO_MAPPING_REVIEW.md`](./AUDIO_MAPPING_REVIEW.md) until the owner approves a functional mapping. Replacing a cue later changes the catalog entry and, if needed, the event target; the UI does not change.

## Published final pack

The owner authorized publishing the 236 final MP3 files even with contractual review of
the ElevenLabs provenance still pending. This section records the owner decision; it does
**not** claim provider approval or a completed legal review.

| Concern | Behaviour |
|---|---|
| Source | The private reviewed package stays outside the repository. Only its 236 MP3 files were copied to `public/assets/audio/final/`; the ZIP, README and manifest were not. |
| Published paths | `assets/audio/final/<campanas|efectos|locuciones|musicas>/<name>.mp3`, all lowercase ASCII, no spaces or accents |
| Catalog | `src/domain/publishedAudioAssets.ts` lists 236 `asset_key` → `src` → `durationSeconds` rows, sorted by key |
| Integrity | Every published file was checked against the source ZIP with SHA-256 and byte size before the build; the result is 236/236 matches |
| Production | The runtime reads the static catalog; each MP3 is fetched only when its cue plays, under Vite's Pages base path |
| Build and Pages | `npm run verify:pages -- <repo>` asserts 236 MP3 files in `dist/`, every catalog URL returns 200, and no ZIP, manifest or private README is present |
| Fallback | A missing key or failed download stays silent and never blocks a mission; synthesized cues cover the legacy event ids |
| Bells | The final bell MP3 plays when present; otherwise the synthesized `effect.bell.*` tone |
| Git | Only the 236 MP3 files and the generated catalog are tracked. No ZIP or private metadata is committed. |

Mapping rules in `audioPackBoundary.ts`:

- 229 published keys have a documented event or an approved fallback; the 7 keys in
  `UNMAPPED_AUDIO_REASONS` are published and catalogued but deliberately answer no event.
- A day-specific locution always beats the cross-cutting common set. Common success,
  error and hint rows are used only when the compatible day-specific cue is missing; the
  queue and rotation keep reactions from piling up.
- In-game help (`ayuda`, zone hints and model views) is its own `help` slot. It never
  borrows `buscar-regalo`/`pista`, so asking for a zone hint cannot reveal a hiding place;
  a day without a mapped `ayuda` stays silent instead of falling back to the gift clue.
- Day 24 plays `regalo-encontrado-completo` only when `stars >= total`; otherwise it
  plays the short variant (review decision D10).
- The welcome locution never autoplays: the calendar card asks for an explicit click and
  keeps a visible replay button.
- Every mission plays its intro first and keeps the stage gated until the real voice end.
  A disabled or muted voice channel, a missing cue or a failed download unlocks at once;
  leaving the mission releases any pending intro through the mission scope. Games do not
  mount before the gate opens, so no timer, sequence, animation or recording starts early.
- When the objective is complete the game auto-advances after a brief visual confirmation.
  The automatic main clue waits for `onVoiceIdle`, so the completion locution, the hint and
  the intro never overlap; a disabled/missing voice unlocks the hint immediately.
- `music.ambient` covers the calendar, `music.mission` the normal missions, `music.mystery`
  the mystery set (days 14, 20, 22 and 24) and `music.celebration` the all-24-stars
  moment. Day 1 keeps `music.dance`, day 7 stops background music for its isolated
  karaoke stage and day 18 starts no music during its sequences.
- Day 7 plays the definitive countdown and the six published style locutions. The lyric,
  style and progress follow the real instrumental position when it exists; without a
  stored base the clamped fixed clock keeps the voices, styles and completion available.
  The local instrumental ducks only while the manager reports a real voice source, never
  merely because a style block changed.
- The day 25 special has its own events: four locutions, the magic envelope effect and
  `music.finale`.

## Pending limits

- The 236 final MP3 files are published. Contractual review of the ElevenLabs provenance
  remains pending; publication is an owner decision, not a provider approval.
- The six day 7 style locutions are published and active by `asset_key`; the
  instrumental base is still an adult local choice, not published, and no lyric audio is
  published. The displayed traditional «Arre borriquito» lyric is fixed in code; the carol
  audio remains unauthorized.
- Day 1 now records a mixed stream: the camera/microphone input plus the live music and
  voice channels, tapped after the manager gains through a limiter. The clip therefore
  carries the same ducking, mute and statue-pause behaviour the child hears, and the song
  and Trasto stay clearly audible without clipping. The recorder waits for the mix
  `AudioContext` to be running, keeps the destination alive with an inaudible oscillator
  and uses one-second slices; if the context cannot be activated it falls back to the
  microphone-only stream instead of saving silence. Real-device audio-graph QA is still
  pending, including autoplay-policy suspension and the fallback path.
- Day 7 keeps its microphone-only recording scope. It now starts the recorder only after
  its local context is running, adds the same keep-alive source and timeslices, and stops
  the recorder before releasing the context and camera tracks so `onstop` can flush the
  final chunk; a missing audio codec in a forced container is avoided by using the browser
  default when the recorded stream has audio.
- 7 published assets deliberately have no compatible event: `common.arbol-completo` (the
  fanfare covers that moment), day 08 help/error, day 13 jokes and day 20/22 help. They
  are catalogued and served but never trigger an invented event.
- D13 is resolved by measurement: the 5.840 s day 1 countdown locution plays from the
  start button and is never truncated. The countdown window is six seconds, so the
  music starts only after the locution ends.
- The day 7 instrumental remains a local adult choice, never a catalog entry.
- Real-device audio QA (speakers, autoplay, suspension, ducking on a real device) is
  still pending; see [`QA_AUDIO.md`](./QA_AUDIO.md).
- The earlier native-review blocker is not claimed as resolved; this owner publication
  decision does not rewrite that separate review record.

## Checklist

- [x] Central music, voice and effects catalog with provisional entries.
- [x] Semantic event contract for the cue moments already wired.
- [x] Context created or resumed only from a user interaction.
- [x] Local music, voice, effects and volume preferences.
- [x] One voice at a time, duplicate suppression and a bounded queue.
- [x] Music attenuation while a voice is audible.
- [x] Music, effect and view transitions never cut a locution.
- [x] Non-blocking effects.
- [x] Mission-scope cleanup on exit and app cleanup on unmount.
- [x] Silent fallback with a clear notice for browser, autoplay and asset failures.
- [x] Accessible parental controls and a simple child silence/volume surface.
- [x] Domain, capability, timing and storage tests.
- [x] Published final pack: 236 MP3 files under `public/assets/audio/final/`, 229 mapped
      or covered by an approved fallback, 7 explicit unmapped, verified durations,
      synthesized fallback for a missing key and the six day 25 special cues in production.
- [x] Explicit welcome with replay, approved calendar/mission/mystery/celebration music
      and common-locution fallback precedence.
- [x] Reward return waits for the reviewed gift locution instead of cutting it.
- [x] Common mission-intro gate waits for the real locution end and never traps gameplay
      when the voice is disabled, muted, missing or failing.
- [x] Day 2, 6 and 11 game reactions, last-item cues and step cues use the published pack
      through the shared queue.
- [x] Day 7 definitive countdown and six published style locutions, with real-voice
      ducking and a playable no-instrumental fallback.
- [x] Recorded narration and music published by owner decision (contractual review pending).
- [x] Day 1 recording mix including the live music and manager voice channels.
- [x] Recorder readiness, inaudible keep-alive, one-second timeslices and post-`onstop`
      release for the optional day 1 and day 7 clips. Real-device validation is still
      pending.
- [ ] Day 7 recording mix including the instrumental and manager voices.
- [ ] Real-device audio QA and contractual review closed.
