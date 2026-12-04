import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const PROJECT_ROOT = resolve(__dirname, '../../..')
const SRC_ROOT = resolve(PROJECT_ROOT, 'src')
const CSS_PATH = resolve(SRC_ROOT, 'index.css')

function readSource(relativePath: string): string {
  return readFileSync(resolve(SRC_ROOT, relativePath), 'utf8')
}

test('maths operations never render numeric values and the table is separate', () => {
  const day14 = readSource('components/games/MathLockGame.tsx')
  const day24 = readSource('components/games/finale/IntelligenceCrystal.tsx')

  for (const source of [day14, day24]) {
    assert.doesNotMatch(source, /math-expression__value/)
    assert.doesNotMatch(source, /showNumbers/)
  }

  assert.doesNotMatch(day24, /FINAL_INTEL_VALUES\[term\.symbol\]/)
  assert.match(day14, /<table className="math-table">/)
  assert.match(day24, /<table className="math-table">/)
  assert.match(day14, /game\.math\.(tree|gift|reindeer|star)/)
})

test('the child mystery bag no longer lists safe example objects', () => {
  const source = readSource('components/games/TouchBagGame.tsx')

  assert.doesNotMatch(source, /TOUCH_BAG_SAFE_IDEAS/)
  assert.doesNotMatch(source, /Ideas de objetos seguros/)
  assert.match(source, /TOUCH_BAG_SLOT_IDS/)
  assert.match(source, /game\.touch\.bag/)
})

test('day 8 uses individual wooden tiles, a hero clue and auto-advance', () => {
  const source = readSource('components/games/WordScrambleGame.tsx')

  assert.match(source, /scramble-tile/)
  assert.match(source, /scramble-hero/)
  assert.match(source, /useAutoAdvance/)
  assert.doesNotMatch(source, /game\.word\.board/)
})

test('day 17 is hold-to-reveal and gates the manual hit', () => {
  const source = readSource('components/games/CharadesGame.tsx')

  assert.match(source, /canConfirmCharadeHit/)
  assert.match(source, /revealCharadeAnimal/)
  assert.match(source, /hideCharadeAnimal/)
  assert.match(source, /onPointerDown/)
  assert.match(source, /onPointerUp/)
  assert.match(source, /onKeyDown/)
  assert.match(source, /disabled=\{!canConfirm\}/)
})

test('day 21 shows one large phase image and swaps it on success', () => {
  const source = readSource('components/games/SnowmanGame.tsx')

  assert.match(source, /snowmanPhaseImageIndex/)
  assert.match(source, /snowman-figure__box/)
  assert.match(source, /snowman-figure__image--active/)
  assert.doesNotMatch(source, /snowman-gallery/)
})

test('days 18 and 24 share the bell stand composition', () => {
  const day18 = readSource('components/games/BellSimonGame.tsx')
  const day24 = readSource('components/games/finale/MemoryCrystal.tsx')

  for (const source of [day18, day24]) {
    assert.match(source, /BellStand/)
    assert.match(source, /feedback/)
    assert.doesNotMatch(source, /type="checkbox"/)
  }
})

test('day 22 auto-advances without leaking the answers in the intro', () => {
  const source = readSource('components/games/SymbolCipherGame.tsx')

  assert.match(source, /useAutoAdvance/)
  assert.match(source, /advanceOnce/)
  assert.doesNotMatch(source, /descifrar (RENO|MAGIA|REGALO|LUNA|TRINEO|ESTRELLA)/)

  // Regression: the final correct word must advance the domain state to
  // `complete: true`; an early return left the game visually complete without
  // enabling `useMissionCompletion`, so no reward/clue followed.
  const advanceStart = source.indexOf('function advanceOnce')
  const advanceEnd = source.indexOf('useAutoAdvance', advanceStart)
  const advanceBody = source.slice(advanceStart, advanceEnd)

  assert.ok(advanceStart > -1 && advanceEnd > advanceStart)
  assert.match(advanceBody, /advanceCipherRound\(game, current\)/)
  assert.doesNotMatch(advanceBody, /roundIndex \+ 1 >= game\.rounds\.length/)
})

test('day 24 shows the conjure phrase only after the cipher is solved', () => {
  const source = readSource('components/games/finale/MagicCrystal.tsx')
  const phraseIndex = source.indexOf('{FINAL_MAGIC_PHRASE}')
  const pronunciationIndex = source.indexOf('{solved && !complete ?')

  assert.ok(phraseIndex > -1)
  assert.ok(pronunciationIndex > -1)
  assert.ok(
    phraseIndex > pronunciationIndex,
    'the phrase must not be rendered before the solved pronunciation step',
  )
  assert.doesNotMatch(source, /LUZ Y MAGIA/)
  assert.match(source, /FINAL_MAGIC_GROUP_LENGTHS/)
  assert.match(source, /submitMagicPhrase/)
})

test('the app persists the star before returning and keeps preview isolated', () => {
  const source = readSource('App.tsx')

  assert.match(source, /STAR_EARNED_EVENT/)
  assert.match(source, /persistBeforePublish/)
  assert.match(source, /onRewardReturn/)
  assert.match(source, /usingDemoProgress/)
  assert.match(source, /data-star-day/)
  assert.match(source, /shouldReturnToCalendar|handleRewardReturn/)
})

test('celebration and success audio run only after a successful save', () => {
  const source = readSource('App.tsx')

  const confirmIndex = source.indexOf('onConfirmGift={() => {')
  const savedIndex = source.indexOf('const saved = handleConfirmGift()', confirmIndex)
  const celebrationAudioIndex = source.indexOf(
    'playGiftConfirmed(',
    confirmIndex,
  )

  assert.ok(confirmIndex > -1)
  assert.ok(savedIndex > confirmIndex, 'the gift confirmation must be persisted first')
  assert.ok(
    celebrationAudioIndex > savedIndex,
    'celebration audio must wait for the save result',
  )
  assert.match(
    source,
    /if \(saved && !alreadyFound\) \{\s*playGiftConfirmed\(/,
  )

  const completeIndex = source.indexOf('onCompleteMission={() => {')
  const completeSaveIndex = source.indexOf('if (updateProgress(next))', completeIndex)
  const successAudioIndex = source.indexOf(
    'playMissionComplete(view.day)',
    completeIndex,
  )

  assert.ok(completeIndex > -1)
  assert.ok(completeSaveIndex > completeIndex, 'mission completion must be persisted first')
  assert.ok(
    successAudioIndex > completeSaveIndex,
    'success audio must wait for the save result',
  )
})

test('the mission intro gates the stage until the real locution ends', () => {
  const panel = readSource('components/MissionPanel.tsx')

  assert.match(panel, /shouldPlayMissionIntro/)
  assert.match(panel, /playMissionIntro\(day, missionAudioScope\(day\)\)/)
  assert.match(panel, /onVoiceIdle\(finish\)/)
  assert.match(panel, /missionIntroFallbackMs\(voiceBusyMs\(\)\)/)
  assert.match(panel, /!introReady/)
  assert.match(panel, /Escuchando a Trasto/)
})

test('day 2 alternates reactions and announces the last pair and completion', () => {
  const source = readSource('components/games/MemoryGame.tsx')

  assert.match(source, /playMissionReaction\(mission\.day, 'error'\)/)
  assert.match(source, /playMissionReaction\(mission\.day, 'success'\)/)
  assert.match(source, /playMissionSlot\(mission\.day, 'last'\)/)
  assert.match(source, /playMissionSlot\(mission\.day, 'complete'\)/)
  assert.match(source, /memoryMatchCue/)
  assert.doesNotMatch(source, /setState\(\(current\) => flipMemoryCard/)
})

test('day 6 separates help from the gift clue and never re-announces a found spot', () => {
  const source = readSource('components/games/SpotDifferenceGame.tsx')

  assert.match(source, /playMissionHelp\(mission\.day\)/)
  assert.match(source, /playMissionReaction\(mission\.day, 'error'\)/)
  assert.match(source, /playMissionReaction\(mission\.day, 'success'\)/)
  assert.match(source, /playMissionSlot\(mission\.day, 'last'\)/)
  assert.match(source, /playMissionSlot\(mission\.day, 'complete'\)/)
  assert.match(source, /spotDifferenceCue/)
  assert.match(source, /outcome\.result === 'already-found'/)
  assert.doesNotMatch(
    source,
    /already-found'\)\s*\{[^}]*playMissionReaction/,
    'a repeated hotspot must not pronounce a new success line',
  )
})

test('day 7 plays the countdown and style locutions and ducks the base from real voice activity', () => {
  const source = readSource('components/games/KaraokeGame.tsx')

  assert.match(source, /playMissionSlot\(mission\.day, 'timer', 0\)/)
  assert.match(source, /playMissionSlot\(mission\.day, 'style', index\)/)
  assert.match(source, /onVoiceActivity\(setStyleVoiceActive\)/)
  assert.match(source, /stopMusic\(\)/)
  assert.match(source, /styleCueRef\.current/)
  assert.doesNotMatch(source, /karaokeStyleVoice/)
})

test('day 1 defaults to the rear camera and lets the family switch before recording', () => {
  const source = readSource('components/games/DanceGame.tsx')

  // Rear camera is the intended default; the explicit selector can still ask
  // for the front camera, and both sides are requested through the shared
  // `ideal` constraints so a one-camera device falls back instead of failing.
  assert.match(source, /useState<CameraFacing>\('environment'\)/)
  assert.match(source, /handleFacingChange\('environment'\)/)
  assert.match(source, /handleFacingChange\('user'\)/)
  assert.match(source, /prepareCamera\(nextFacing\)/)
  assert.match(source, /cameraConstraints\(attempt\.facing, attempt\.withAudio\)/)
  assert.match(source, /streamFacingMode\(stream\)/)

  // A swap must invalidate the previous request and release the old tracks.
  assert.match(source, /releasePreview\(\)/)
  assert.match(source, /stopTracks\(stream\)/)

  // Recording and dancing lock the selector so a mid-clip swap is impossible.
  assert.match(source, /recordingControlsLocked/)
  assert.match(source, /recorderState === 'recording'/)
})

test('day 1 records the live song and Trasto alongside the microphone', () => {
  const dance = readSource('components/games/DanceGame.tsx')
  const manager = readSource('audio/audioManager.ts')
  const bridge = readSource('audio/audioPackBridge.ts')

  assert.match(dance, /createRecordingMix\(media/)
  assert.match(dance, /resolveDanceRecordingMix\(hasMicrophone\)/)
  assert.match(dance, /recordingMixRef/)
  assert.match(dance, /releaseRecordingMix\(\)/)

  // The manager taps the existing live channels, so mute, ducking and the
  // statue pause still apply, and a limiter protects the summed taps.
  assert.match(manager, /public createRecordingMix/)
  assert.match(manager, /createMediaStreamDestination/)
  assert.match(manager, /createDynamicsCompressor/)
  assert.match(manager, /tap\(this\.channels\.music, options\.musicGain\)/)
  assert.match(manager, /tap\(this\.channels\.voice, options\.voiceGain\)/)
  assert.match(manager, /microphoneStream\?\.getAudioTracks/)
  assert.match(bridge, /audioManager\.createRecordingMix/)
})

test('day 1 waits for a running mix before starting the recorder', () => {
  const dance = readSource('components/games/DanceGame.tsx')
  const manager = readSource('audio/audioManager.ts')

  // The shared mix exposes an explicit readiness check, keeps the destination
  // alive with an inaudible source and cleans it up with the graph.
  assert.match(manager, /ensureRunning\(\): Promise<boolean>/)
  assert.match(manager, /keepAliveOscillator = context\.createOscillator\(\)/)
  assert.match(manager, /keepAliveGain\.gain\.value = RECORDING_KEEP_ALIVE_GAIN/)
  assert.match(manager, /keepAliveOscillator\.stop\(\)/)

  // Day 1 never builds the recorder before the context is running and uses a
  // bounded slice so data is not held until the end.
  assert.match(dance, /await mix\.ensureRunning\(\)/)
  assert.match(dance, /selectRecorderMimeType\(mediaRecorderSupports, hasAudio\)/)
  assert.match(dance, /recorder\.start\(RECORDING_TIMESLICE_MS\)/)

  const awaitIndex = dance.indexOf('await mix.ensureRunning()')
  const recorderIndex = dance.indexOf('new MediaRecorder(recordingStream')

  assert.ok(awaitIndex > -1, 'the recorder must wait for the mix')
  assert.ok(recorderIndex > awaitIndex, 'the recorder is created after readiness')
})

test('day 7 keeps the audio graph alive until onstop flushes the clip', () => {
  const karaoke = readSource('components/games/KaraokeGame.tsx')

  assert.match(karaoke, /RECORDING_KEEP_ALIVE_GAIN/)
  assert.match(karaoke, /keepAliveOscillator\.start\(\)/)
  assert.match(karaoke, /keepAlive\.oscillator\.stop\(\)/)
  assert.match(karaoke, /selectRecorderMimeType\(mediaRecorderSupports, hasAudio\)/)
  assert.match(karaoke, /recorder\.start\(RECORDING_TIMESLICE_MS\)/)

  // The song end stops the recorder first and defers releasing the context and
  // tracks; onstop performs that release after the final chunk is built.
  assert.match(karaoke, /releaseAfterStopRef\.current = true/)
  assert.match(
    karaoke,
    /releaseAfterStopRef\.current = false\s*\n\s*releasePreviewResources\(\)/,
  )

  const stopRequest = karaoke.indexOf('releaseAfterStopRef.current = true')
  const recorderStop = karaoke.indexOf('recorder.stop()', stopRequest)

  assert.ok(recorderStop > stopRequest, 'the recorder stops before release is deferred')

  const onstop = karaoke.indexOf('recorder.onstop = () => {')
  const onstopRelease = karaoke.indexOf('releaseAfterStopRef.current', onstop)

  assert.ok(onstop > -1 && onstopRelease > onstop)
})

test('day 1 describes a missing microphone without hiding the mixed audio', () => {
  const source = readSource('components/games/DanceGame.tsx')
  const noticeStart = source.indexOf('No se pudo abrir el micrófono')
  const noticeEnd = source.indexOf('La misión sigue igual.', noticeStart)
  const notice = source.slice(noticeStart, noticeEnd)

  assert.ok(noticeStart > -1 && noticeEnd > noticeStart)

  // Without a microphone only the child's voice is missing. The mixed clip
  // still carries the song and Trasto, and the Web Audio fallback is named.
  assert.match(notice, /no se grabará tu voz/)
  assert.match(notice, /canción/)
  assert.match(notice, /voz de Trasto/)
  assert.match(notice, /si el navegador no puede mezclar/)
  assert.doesNotMatch(notice, /imagen sin sonido/)
})

test('day 11 voices every approved step and cancels it on pause or finish', () => {
  const source = readSource('components/games/GuidedDrawingGame.tsx')

  assert.match(source, /playMissionSlot\(mission\.day, 'step', state\.stepIndex\)/)
  assert.match(source, /stopMissionVoice\(\)/)
  assert.match(source, /voiceRun/)
  assert.match(source, /playedCueRef/)
})

function gameSources(): { file: string; source: string }[] {
  const root = resolve(SRC_ROOT, 'components/games')
  const files: string[] = []

  function walk(directory: string): void {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = resolve(directory, entry.name)

      if (entry.isDirectory()) {
        walk(path)
      } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
        files.push(path)
      }
    }
  }

  walk(root)

  return files.map((path) => ({
    file: path.slice(root.length + 1),
    source: readFileSync(path, 'utf8'),
  }))
}

test('every knowledge-based mission auto-advances and only recordings keep Continue', () => {
  const sources = gameSources()
  const withContinue = sources
    .filter(({ source }) => source.includes('Continuar'))
    .map(({ file }) => file)
    .sort()

  // The two optional-recording games keep the explicit family action so the
  // clip can be previewed, saved or downloaded. Every other final Continue is
  // gone in favour of the shared auto-completion control.
  assert.deepEqual(withContinue, ['DanceGame.tsx', 'KaraokeGame.tsx'])

  for (const file of withContinue) {
    const source = sources.find((entry) => entry.file === file)?.source ?? ''

    assert.match(source, /recordingUrl \?/, `${file} must gate Continue on a clip`)
    assert.match(source, /useMissionCompletion/)
  }

  const shared = readSource('components/useMissionCompletion.ts')
  assert.match(shared, /MISSION_COMPLETION_CONFIRMATION_MS/)
  assert.match(shared, /useAutoAdvance/)
})

test('the necessary physical confirmations stay manual', () => {
  const redOutfit = readSource('components/games/RedOutfitGame.tsx')
  const drawing = readSource('components/games/GuidedDrawingGame.tsx')
  const pyramid = readSource('components/games/CupPyramidGame.tsx')

  assert.match(redOutfit, /Confirmar la invasión roja/)
  assert.doesNotMatch(redOutfit, /useMissionCompletion/)
  assert.match(drawing, /He terminado mi reno/)
  assert.match(pyramid, /Confirmar la pirámide/)
})

test('the completed mission reveals its main clue after the real voice ends', () => {
  const panel = readSource('components/MissionPanel.tsx')

  assert.match(panel, /!introReady \|\| !missionCompleted \|\| !mainHint \|\| mainHintRevealed/)
  assert.match(panel, /onVoiceIdle\(reveal\)/)
  assert.match(panel, /revealHintRef\.current\('main'\)/)
  assert.match(panel, /hasVoice\(\)/)
})

test('the home tree comes before the doors and the empty wooden banner is gone', () => {
  const app = readSource('App.tsx')
  const calendar = readSource('components/CalendarGrid.tsx')
  const treeIndex = app.indexOf('<StarTree')
  const calendarIndex = app.indexOf('<CalendarGrid')

  assert.ok(treeIndex > -1 && calendarIndex > -1)
  assert.ok(treeIndex < calendarIndex, 'the tree must precede the doors in the home layout')
  assert.match(app, /home-layout/)
  assert.match(app, /app--home/)
  assert.doesNotMatch(calendar, /calendar__banner/)
})

test('the new star animation is visible and never persisted for a reload', () => {
  const app = readSource('App.tsx')
  const css = readFileSync(CSS_PATH, 'utf8')

  assert.match(app, /const \[celebratedDay, setCelebratedDay\] = useState<MissionDay \| null>/)
  assert.doesNotMatch(app, /saveAppState\([^)]*celebratedDay/)
  assert.match(css, /\.star--celebrating::after/)
  assert.match(css, /@keyframes star-sparkle/)
  assert.match(css, /\.home-layout/)
  assert.match(css, /\.home-layout \.tree\s*\{\s*order:\s*1;/)
})

test('the demo returns to its own calendar without publishing a child star', () => {
  const app = readSource('App.tsx')
  const confirmIndex = app.indexOf('function handleConfirmGift')
  const demoGuard = app.indexOf('if (!usingDemoProgress)', confirmIndex)
  const eventIndex = app.indexOf('STAR_EARNED_EVENT', confirmIndex)

  assert.ok(confirmIndex > -1)
  assert.ok(demoGuard > confirmIndex)
  assert.ok(eventIndex > demoGuard, 'the child reward event must stay behind the demo guard')
  assert.match(app, /function handleRewardReturn\(\)/)
  assert.match(app, /setCelebratedDay\(day\)/)
})

test('the child mission surfaces use warm translucent parchment, not dark dashboard panels', () => {
  const css = readFileSync(CSS_PATH, 'utf8')
  const start = css.indexOf('Warm child surfaces (block D)')

  assert.ok(start > -1, 'the block D child surface layer must exist')
  assert.ok(start > css.indexOf('.mission {'), 'the warm layer must override the base mission panel')
  assert.ok(start > css.indexOf('.math-step {'), 'the warm layer must override the maths step')
  assert.ok(start > css.indexOf('.game__complete {'), 'the warm layer must override the completion card')
  const block = css.slice(start)

  for (const token of [
    '--child-paper',
    '.mission .hint-card',
    '.mission .notice',
    '.mission .math-step',
    '.mission .math-table',
    '.mission .math-key',
    '.mission .game__complete',
    '.mission .button--secondary',
    '.app--home .tree',
    'backdrop-filter: blur(10px)',
  ]) {
    assert.ok(block.includes(token), `block D must include ${token}`)
  }

  assert.doesNotMatch(
    block,
    /\.adult-panel|\.adult-gate|\.album-panel|\.special25-adult/,
    'the warm layer must not touch the parental panel',
  )
  assert.match(block, /linear-gradient\(155deg, var\(--child-paper\)/)
})

test('day 14 and day 24 hidden clues are illustration-only equations', () => {
  const day14 = readSource('components/games/MathLockGame.tsx')
  const day24 = readSource('components/games/finale/IntelligenceCrystal.tsx')
  const equation = readSource('components/games/MathEquation.tsx')

  assert.match(day14, /MATH_HIDDEN_EQUATION/)
  assert.match(day14, /<MathEquation/)
  assert.doesNotMatch(day14, /El regalo más la estrella/)

  assert.match(day24, /FINAL_INTEL_HIDDEN_EQUATION/)
  assert.match(day24, /<MathEquation/)
  assert.doesNotMatch(day24, /El reno más el trineo/)

  assert.match(equation, /aria-label=\{equationLabel/)
  assert.doesNotMatch(equation, /symbolValue|MATH_VALUES|FINAL_INTEL_VALUES/)
})

test('the day 14 and day 24 slots play specific reactions instead of generic ones', () => {
  const day14 = readSource('components/games/MathLockGame.tsx')
  const day24 = readSource('components/games/finale/IntelligenceCrystal.tsx')

  assert.match(day14, /voice\.trasto\.day14\.valor-correcto/)
  assert.match(day14, /voice\.trasto\.day14\.valor-error/)
  assert.match(day14, /playMissionSlot\(14, 'help'/)
  assert.match(day14, /voice\.trasto\.day14\.codigo-error/)
  assert.doesNotMatch(day14, /playMissionReaction/)

  assert.match(day24, /voice\.trasto\.day24\.inteligencia-valor/)
  assert.match(day24, /voice\.trasto\.day24\.inteligencia-error/)
  assert.doesNotMatch(day24, /playMissionReaction/)
})

test('the mobile frame and new game layouts exist in the stylesheet', () => {
  const css = readFileSync(CSS_PATH, 'utf8')

  for (const selector of [
    '@media (max-width: 640px)',
    '.maze-board',
    '.maze-reindeer',
    '.scramble-tile',
    '.simon-stage .simon-bells',
    '.snowman-figure__box',
    '.cipher-word__group',
    '.star--celebrating',
    'prefers-reduced-motion',
  ]) {
    assert.ok(css.includes(selector), `${selector} must be styled`)
  }

  assert.match(css, /\.app__logo-image\s*\{[^}]*width:\s*min\(58%/)
  assert.match(css, /overflow-x:\s*clip/)
})

test('the day 25 special stays independent, local and media-safe', () => {
  const panel = readSource('components/Special25Panel.tsx')
  const photoStep = readSource('components/Special25PhotoStep.tsx')
  const adultPhoto = readSource('components/Special25AdultPhoto.tsx')
  const calendar = readSource('components/CalendarGrid.tsx')
  const app = readSource('App.tsx')
  const css = readFileSync(CSS_PATH, 'utf8')

  assert.match(calendar, /isSpecial25Available/)
  assert.match(calendar, /data-special25/)
  assert.match(calendar, /No necesita estrellas/)
  assert.match(calendar, /door--special25/)
  assert.doesNotMatch(calendar, /special25-spotlight/)

  assert.match(app, /special-25/)
  assert.match(app, /Special25AudioScope/)
  assert.match(app, /<Special25Panel/)

  // No mission progress write and no star from the special.
  assert.doesNotMatch(panel, /completeMission|confirmGiftFound|countStars|earnStar/)
  assert.match(panel, /day: SPECIAL_DAY/)
  assert.match(panel, /store\.save\(/)
  assert.match(panel, /playSpecialEvent\('special\.photo-received'\)/)
  assert.match(panel, /SPECIAL25_FAREWELL_WITHOUT_PHOTO/)
  assert.match(panel, /SPECIAL25_PHYSICAL_KEEPSAKE_NOTE/)
  assert.doesNotMatch(panel, /audioManager/)
  assert.doesNotMatch(panel, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/)

  // Camera and gallery are explicit, and every exit stops tracks.
  assert.match(photoStep, /getUserMedia/)
  assert.match(photoStep, /track\.stop\(\)/)
  assert.match(photoStep, /releaseCamera/)
  assert.match(photoStep, /cameraEnabled/)
  assert.match(photoStep, /resolveAlbumMediaType/)
  assert.doesNotMatch(photoStep, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/)

  // Adult configuration is local and reversible.
  assert.match(adultPhoto, /saveSpecialTrastoPhoto/)
  assert.match(adultPhoto, /removeSpecialTrastoPhoto/)
  assert.match(adultPhoto, /revokeObjectURL/)
  assert.match(adultPhoto, /special25\.letter/)
  assert.match(adultPhoto, /special25\.diploma/)
  assert.doesNotMatch(adultPhoto, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/)

  for (const selector of [
    '.special25-envelope',
    '.special25-photo',
    '.special25-sending',
    '.special25-memory',
    '.special25-farewell',
    '.special25-adult',
  ]) {
    assert.ok(css.includes(selector), `${selector} must be styled`)
  }

  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.special25-sending__magic/)
})
