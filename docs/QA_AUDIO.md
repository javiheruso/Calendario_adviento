# Real-device QA — audio system

**Status: published pack implemented; real-device execution still pending.** The
automated suite covers the catalog, preference rules, mixing math, capability decisions,
storage contract, the 236-asset mapping boundary, the published catalog and the Pages
build integrity. It does not exercise a real `AudioContext`, browser autoplay policy,
speaker output, decoded files or device suspension.

**Publication status: owner-authorized, contractual review pending.** The owner decided
to publish the 236 final MP3 files even though review of the ElevenLabs provenance is not
closed. This document records that owner decision. It does **not** claim provider approval,
a completed legal review or that every file has per-item approval evidence. The 236 files
are served from `public/assets/audio/final/`; the private ZIP, manifest, README, hashes and
approval notes are not published.

This checklist verifies the reusable audio layer plus the published final pack: user-gesture
activation, music/voice/effects preferences, volume, music ducking while a voice is active,
non-blocking effects, mission cleanup, silent recovery from failures, the 236 published
MP3 files and the six day 25 special cues in production.

## Quick path

1. Build and serve the production artifact: `npm run build`, then `npm run preview`.
2. On the child calendar, use the audio bar once with the speakers at a safe volume.
3. Unlock the parental panel and open **Sonido**.
4. Execute the matrix on the family phone and on a second browser if available.
5. Record device, OS, browser version and result per test.
6. Do not mark audio ready until autoplay, fallback, cleanup and preference persistence pass.

## Preconditions

| Item | Requirement |
|------|-------------|
| App | Published build served from `localhost`, HTTPS or the GitHub Pages URL |
| Speakers | Device volume audible but comfortable; headphones optional |
| Adult access | A configured PIN and an unlocked parental panel |
| Child access | The normal child calendar without unlocking the panel |
| Network | Audio uses static assets only; no upload, telemetry or third-party audio request. The optional family sync is a separate Supabase path and never sends audio. |
| Pack | The 236 MP3 files already ship in `dist/assets/audio/final/`; no ZIP or dev route is needed |

## Test matrix

| ID | Scenario | Steps | Expected result |
|----|----------|-------|-----------------|
| A1 | No audio before a gesture | Load the app, stay on the calendar and watch the browser/devtools audio state | No `AudioContext` starts, no autoplay warning, no welcome narration and no ambient music |
| A2 | First child interaction | Press «Escuchar la bienvenida de Trasto» on the calendar card | The context starts or resumes; the 39.706 s welcome plays once and the button changes to «Volver a escuchar la bienvenida» |
| A3 | Child silence | Press the child silence button twice | Sound stops immediately and returns without reloading |
| A4 | Child volume | Drag the child volume slider from 0 to 100 | Volume follows the slider; 0 silences; the percentage stays readable |
| A5 | Adult channel toggles | In **Sonido**, disable Music, then Voice, then Effects, testing the test tone where relevant | Each toggle affects only its channel; the test tone respects the effects toggle and master volume |
| A6 | Master mute | Enable «Silenciar todo» in the parental section | Every channel is silent even with channel boxes checked |
| A7 | Preference persistence | Change channels and volume, reload the app, reopen **Sonido** | The same values remain; a failed save shows a warning instead of a false success |
| A8 | Test tone | Press «Probar sonido» | A short success chime plays after the interaction; no mission state changes |
| A9 | Stop all | Play the test tone or a mission effect, then press «Detener todo el audio» | Audio stops; controls remain usable |
| A10 | Non-blocking effect | Complete a mission and confirm the gift | Success/celebration effects play when available; the mission, hint and star flow complete even if audio fails |
| A11 | Mission cleanup | Start a mission, trigger an effect, then press «Volver al calendario» | No mission audio continues after leaving; the next mission starts with a clean scope |
| A12 | Day change cleanup | From an adult preview, move between two missions | The previous mission scope stops; no overlapping success/celebration sound |
| A13 | Autoplay blocked | Block sound for the site or use a browser profile that blocks autoplay, then open the app | A clear non-blocking message asks for a sound interaction; every game remains playable |
| A14 | No Web Audio API | Use a browser context without `AudioContext` if available, or stub it out in DevTools | The audio controls report that sound is unavailable; missions remain playable |
| A15 | Missing or blocked asset | Block one `assets/audio/final/...` request in DevTools, then trigger its cue | Playback stays silent, a clear notice appears, and the game is not blocked |
| A16 | Corrupt preferences | In DevTools, set `los24regalos:audio:v1` to invalid JSON or an unknown schema, then reload | Safe defaults return; no crash and no unexpected mute |
| A17 | Voice ducking | Start calendar music and the welcome, then a mission intro | Music drops while the voice is audible and returns when it ends; disabling the voice channel does not duck music |
| A18 | Accessibility | Use keyboard only and a screen reader on the child bar, parental section and test buttons | Every control is reachable, labelled and announced; focus is visible |
| A19 | Small screen | Repeat A2–A5 on a phone in portrait and landscape | Controls stay reachable and readable; no horizontal clipping |
| A20 | Static-only privacy | With DevTools Network open, use every control | Only static first-party assets load; no upload, telemetry or third-party audio request appears |
| A21 | Voice queue | Request the same locution twice, then a different cue while it plays | The duplicate is ignored, the different cue waits, and the first locution finishes before the next starts |
| A22 | Transition without a cut | Start a voice cue inside a mission, then trigger a mission success or gift effect | The effect may overlap the locution but never stops it; leaving the mission still stops the mission scope |
| A23 | Karaoke instrumental import | In the parental panel, import an authorized audio file with the network tab open | The panel saves it only after IndexedDB resolves; no upload or asset request appears; the file plays from a local object URL |
| A24 | Karaoke instrumental audition, replace and delete | Audition the base, replace it, then delete it with confirmation | Each action reports the real result; the previous object URL is revoked, the missing-base warning returns after deletion, and the child karaoke stays playable |
| A25 | Karaoke playback synchronization | Open day 7 with a base saved and start the song | The lyric and style follow the audible position through the countdown boundary; no double-counting or restart when the base begins |
| A26 | Karaoke fallback without a base | Delete the base, open day 7 and finish the song | The fixed clock still completes the mission with a clear note that no base is stored |
| A27 | Karaoke timing validation | Edit phrase/style times to overlap or shorten the song below 60 s, then try to save | The panel lists the problems and refuses the save; restoring defaults succeeds; the child karaoke never uses an invalid timing |
| A28 | Day 25 special in production | Open the day 25 special, then open the envelope, request the photo and finish without a photo | The six final cues play in their moments, one voice at a time, music ducks under voice, and leaving stops the finale music |
| A29 | Day 25 special failure fallback | Block one day 25 MP3 in DevTools and repeat the no-photo path | The special stays fully playable and silent for the blocked cue; no other step is blocked |
| A30 | Welcome replay | Press the welcome button twice | The 39.706 s locution starts again after the current one ends; the card stays usable |
| A31 | Published music policy | Stay on the calendar, open a normal mission (e.g. day 2), open a mystery mission (day 20), then complete the last missing star | Ambient plays on the calendar, mission music in day 2, mystery music in day 20, day 1 keeps the dance track, day 7 stops background music for the karaoke, day 18 starts no music during its sequences and the fanfare plays when the 24th star is saved |
| A32 | Common mission intro gate | Open a mission with the voice channel enabled and watch the stage; then repeat with Voice off or Mute on | The game start button and any timer/sequence appear only after the real intro ends; with voice disabled or muted the stage opens immediately; leaving during the intro stops the locution and no orphan timer remains |
| A33 | Day 2 reactions | Find pairs one by one, a wrong pair, the fifth pair and the sixth pair | Success variants alternate without overlapping, a mismatch speaks the day 2 error cue, the fifth pair replaces the generic success with `ultima-pareja` and the sixth speaks `superada` without stacking |
| A34 | Day 6 reactions and help | Tap a wrong area, a found change, a repeated hotspot, then the zone-help button; find the sixth and seventh changes | Errors use the day 6 error cue, found changes use rotating success cues, a repeated hotspot is silent, zone help uses the day 6 `ayuda` cue (not the gift clue), the sixth change uses `ultima` and the seventh speaks `superada` |
| A35 | Day 11 step voices | Start the drawing, pause, resume, repeat, extend and restart the script; finish early and leave the mission mid-step | Each `pasoNN` plays at 0/5/15/25/35/45/55/65 s, extension never repeats it, pause/finish cancel the pending voice, restart speaks again only after the next start and leaving stops any pending locution |
| A36 | Day 7 style locutions and ducking | Start the song with a saved base and listen through all six style changes | The countdown locution plays once, each style locution plays at its block, the base ducks only while a locution actually sounds and returns immediately after it; no mission/ambient music plays behind the karaoke |
| A37 | Day 7 without an instrumental | Delete the stored base, open day 7 and complete the song | The missing-base note is visible, the countdown and six style locutions still play, the fixed clock drives lyric/style/progress and the mission completes |
| A38 | Automatic mission completion | Open a knowledge-based mission (e.g. day 2, 4, 8, 14 or 18), meet the objective and watch the success message | The success message stays briefly, then the mission completion locution plays without a Continue button; the main clue appears only after that voice ends and never overlaps it |
| A39 | Physical and recording confirmations | Open day 3, 5, 11, 13, 15, 17, 20 or 23; then open day 1 or 7 with and without an optional recording | Physical/craft rounds keep only their necessary confirmation; days 1 and 7 auto-complete without a clip and keep a manual Continue only for a pending/existing recording |
| A40 | Demo reward isolation | Enter adult demo, complete a mission, confirm the gift and wait for the automatic return | The demo calendar shows its own star and animation, child progress is unchanged and no child reward event is published |
| A41 | Home tree and star visibility | Load the child calendar on mobile and desktop, then earn a star and wait for the automatic return | On mobile the tree precedes the doors; on desktop tree and calendar share one composition; after the reward the star is in view without a manual scroll and the animation does not replay on reload |
| A42 | Day 14 and 24 specific reactions | Guess the hidden value correctly and incorrectly, request each progressive help level on day 14, then enter a wrong and the correct code on day 14 and the day 24 intelligence crystal | Day 14 uses valor-correcto/valor-error, ayuda01/ayuda02 and codigo-error; day 24 uses inteligencia-valor and inteligencia-error. No generic success/error line is added on top, and the crystal start/ok cues are not duplicated |
| A43 | Day 1 recorder readiness | Enable the optional recording on day 1, wait for the preview, start the dance and play the clip | The clip contains sound from the first recorded second, the mix context was running before recording started, and the mission completes even if the clip fails |
| A44 | Day 1 mix activation fallback | Enable recording on day 1 and start the dance in a context where `AudioContext.resume()` cannot run (block autoplay, revoke the gesture or simulate a suspended context) | No silent mixed clip is created; the app either records the microphone-only stream or reports the mix failure, and the dance completes without blocking |
| A45 | Day 7 recorder flush | Enable recording on day 7, sing to the end and preview the clip | The clip plays through its final seconds; the audio context and camera tracks are released only after the recorder has flushed, and no silent or truncated ending appears |
| A46 | Recording under suspension | Start a recording on day 1 or day 7, background the app briefly, then return and finish | On return the mission stays playable; if the browser suspends or closes the audio graph, the app reports the fallback instead of showing a false success. Record the exact OS/browser behaviour |

## Recording limits on real devices

- Autoplay policy is browser- and OS-specific. The fix waits for the mix context to be
  `running` and falls back to the microphone-only stream if it cannot be activated; it
  cannot force a browser to resume audio without permission.
- Backgrounding, lock screens and memory pressure can suspend or close the audio graph.
  A suspended context still produces no sound, so A46 records the device behaviour rather
  than promising a universal result.
- The one-second timeslice makes data available during the clip, but the final flush still
  depends on the browser's `MediaRecorder` implementation and on the device having enough
  free storage.
- Safari/iOS may choose MP4 or WebM with different codecs. When the stream has audio the
  app no longer forces a video-only container; the browser default is accepted, so the
  saved extension follows the real negotiated type.
- Day 7 intentionally keeps its microphone-only scope. The instrumental and manager voices
  are not mixed into that clip; a quiet room can still make the microphone track low even
  when the recording graph is healthy.

## Published-pack verification matrix

These checks prove the build, not the device.

| ID | Scenario | Steps | Expected result |
|----|----------|-------|-----------------|
| P1 | Catalog completeness | Open `src/domain/publishedAudioAssets.ts` | Exactly 236 rows, unique keys, unique paths, positive durations |
| P2 | Pages-safe paths | Inspect every `src` | Only `assets/audio/final/<category>/<name>.mp3`, lowercase ASCII, no spaces or accents |
| P3 | Source integrity | Recompute SHA-256 and size for the 236 published files against the private source ZIP | 236/236 matches, total 31,093,847 bytes |
| P4 | Build includes audio | Run `npm run build` and count `dist/**/*.mp3` | Exactly 236 files |
| P5 | No private upload | Search `dist/` for `.zip`, `manifest.json` and the package README | No match |
| P6 | URLs resolve | Run `npm run verify:pages -- Calendario_adviento` | All 236 MP3 URLs return HTTP 200 under the Pages base |
| P7 | No dev route | Search the source and `dist/` for `__local-audio`, `VITE_LOCAL_AUDIO`, `LOCAL_AUDIO_ZIP` and `localAudioPlugin` | No match |
| P8 | Unmapped resources stay catalogued | Inspect `UNMAPPED_AUDIO_REASONS` | 7 keys, all present in the published catalog, none wired to an event |
| P9 | Karaoke stays local | Inspect `public/` and the build | No karaoke base or lyric audio is published; IndexedDB import remains the only path for the base. The six reviewed `dia07-estiloNN` locutions are part of the published 236-file pack and are the only day 7 style audio |
| P10 | Fallback behavior | Temporarily block or remove one published key at runtime | The cue stays silent without blocking the mission |

## Evidence template

Copy this block per device and attach it to the phase report:

```text
Device:
OS and version:
Browser and version:
Secure context (localhost/HTTPS):
Tests executed: A1–A42, P1–P10
Result per test:
Failures and console errors:
AudioContext state after first gesture:
Preference values after reload:
Mission audio after leaving (none/lingering):
Voice ducking result:
Published asset URL and HTTP status for one sampled MP3:
Screenshots or recordings (optional):
```

## Automated coverage already in place

`npm test` covers:

- catalog coverage for music, voice and effects;
- provisional fallback flags, id prefixes, tone bounds and silent notes;
- the 236-row published catalog, unique keys/paths and Pages-safe MP3 paths;
- the 229 mapped / 7 explicit unmapped boundary against the published catalog;
- the semantic event contract and the app shell using it;
- declared/provisional durations and single-voice start/queue/ignore decisions;
- default, corrupt and out-of-range preferences;
- volume clamping and rounding;
- mute, channel toggles, volume, ducking and the “disabled voice must not duck” rule;
- unsupported, gesture-gated and already-running capability decisions;
- storage round-trip, unknown schema, corrupt JSON and save failure;
- karaoke timing validation, normalization and local storage;
- karaoke real-position synchronization and the fixed-clock fallback boundaries;
- karaoke instrumental IndexedDB round-trip, replacement, deletion, quota/invalid mapping and unavailable fallback;
- the publication boundary: exactly the 236 final MP3 files in `public/`, no karaoke base or lyric audio, no active `file` cue in the fallback catalog and no network path for the karaoke base;
- the six published style-locution contracts, the sleepy 5.6-second duration and each locution fitting its 12-second block;
- the common mission-intro gate decision and declared-window fallback;
- day 2 and day 6 last/complete cue decisions, the separate in-game help slot and the no-announcement path for an already-found hotspot;
- day 11 published step durations fitting each approved drawing window;
- the shared recorder readiness, inaudible keep-alive, one-second timeslice, audio-aware
  MIME selection and post-`onstop` release source contracts;
- the shared auto-completion control, the absence of extra Continue buttons outside the
  recording exception, the automatic hint wait and the home tree/calendar order;
- the 7 explicit unmapped keys and the 229 mapped/fallback resolution rules (specific
  before common, rotating variants, day 24 gift rule, exact day 25 special keys, welcome
  and music-surface keys);
- the reward-return delay that prevents cutting a locution;
- the path-free boundary module and the published build check.

`npm run verify:pages -- Calendario_adviento` adds the build-level checks: 117 catalog
images, 236 catalog MP3 files, every URL under the Pages base returns 200, and `dist/`
contains no ZIP, manifest or README.

It does not cover real autoplay policy, decoded assets, speaker output, device suspension,
real IndexedDB quota pressure or screen-reader announcements. Those are the purpose of this
checklist.

## Next step

1. Run A1–A42 and P1–P10 on the family device and record the evidence.
2. Keep the contractual review of the ElevenLabs provenance open and tracked outside this
   document; do not describe the current publication as provider-approved.
3. Keep the karaoke instrumental base local unless a separate authorization covers it.
   The six style locutions are published; the carol base and lyric audio are not. The
   displayed traditional «Arre borriquito» lyric is fixed in code.
4. Run the day 1 recording mix (microphone + live music + Trasto voice into
   `MediaRecorder`) on the family device: confirm both sources are clearly audible, the
   recorder starts only after the mix context is running, the keep-alive/timeslice path
   produces no silent clip, the song still ducks under Trasto without clipping, and a
   one-camera, suspended-context or Web-Audio-unsupported device falls back without
   blocking the dance. Repeat for day 7, confirming the final seconds survive `onstop`
   and that the context/camera are not released before the flush.
5. Treat device autoplay policy, background suspension, Safari MP4/MediaRecorder and
   real track-release timing as hardware-only limits: the automated suite checks the
   source contracts and pure decisions, not a real audio graph. Close the real-device QA
   and contractual review items before calling audio final.
