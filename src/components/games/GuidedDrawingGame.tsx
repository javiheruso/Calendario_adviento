import { useEffect, useRef, useState } from 'react'
import {
  playMissionSlot,
  stopMissionVoice,
} from '../../audio/audioPackBridge'
import { getAsset } from '../../domain/assets'
import {
  GUIDED_DRAWING_EXTENSION_SECONDS,
  GUIDED_DRAWING_STEPS,
  createGuidedDrawingState,
  currentGuidedDrawingStep,
  extendGuidedDrawingStep,
  finishGuidedDrawing,
  isGuidedDrawingComplete,
  pauseGuidedDrawing,
  repeatGuidedDrawingStep,
  resetGuidedDrawing,
  startGuidedDrawing,
  tickGuidedDrawing,
} from '../../domain/games/guidedDrawing'
import { AssetGlyph } from '../AssetGlyph'
import { MissionCompletionAction } from '../MissionCompletionAction'
import { useMissionCompletion } from '../useMissionCompletion'
import type { MissionGameProps } from './types'

/**
 * Day 11: draw a reindeer with closed eyes following the approved temporary
 * script. The family can repeat or extend a step, and the manual finish button
 * works at any time, so the timer never blocks success.
 */
export function GuidedDrawingGame({ mission, onComplete }: MissionGameProps) {
  const [state, setState] = useState(createGuidedDrawingState)
  // Bumped by start, repeat and restart so the same step can speak again while
  // a natural tick only speaks when the step index changes.
  const [voiceRun, setVoiceRun] = useState(0)
  const playedCueRef = useRef<string | null>(null)
  const step = currentGuidedDrawingStep(state)
  const complete = isGuidedDrawingComplete(state)
  const completion = useMissionCompletion(complete, onComplete)

  useEffect(() => {
    if (!state.running) {
      return
    }

    const timerId = window.setTimeout(() => {
      setState((current) => tickGuidedDrawing(current))
    }, 1000)

    return () => window.clearTimeout(timerId)
  }, [state])

  // Each approved 0/5/15/25/35/45/55/65 step owns one `pasoNN` locution. The
  // cue fires on start, on a natural step change, and when the family repeats,
  // resumes or restarts; extending time never repeats it. Pausing does not
  // queue a new locution because `running` is false.
  useEffect(() => {
    if (!state.running || complete) {
      return
    }

    const cueKey = `${voiceRun}:${state.stepIndex}`

    if (playedCueRef.current === cueKey) {
      return
    }

    playedCueRef.current = cueKey
    playMissionSlot(mission.day, 'step', state.stepIndex)
  }, [state.running, state.stepIndex, voiceRun, complete, mission.day])

  function handleStart() {
    const next = startGuidedDrawing(state)

    if (next === state) {
      return
    }

    setState(next)
    setVoiceRun((run) => run + 1)
  }

  function handlePause() {
    stopMissionVoice()
    setState((current) => pauseGuidedDrawing(current))
  }

  function handleRepeat() {
    const next = repeatGuidedDrawingStep(state)

    if (next === state) {
      return
    }

    stopMissionVoice()
    setState(next)
    setVoiceRun((run) => run + 1)
  }

  function handleReset() {
    stopMissionVoice()
    setState(resetGuidedDrawing())
    setVoiceRun((run) => run + 1)
  }

  function handleFinish() {
    stopMissionVoice()
    setState((current) => finishGuidedDrawing(current))
  }

  return (
    <div className="game game--drawing">
      <p className="game__lead">
        Coge papel y lápiz y cierra los ojos. Trasto te irá diciendo qué dibujar paso a
        paso. Puedes repetir una indicación o pedir más tiempo; cuando termines, pulsa el
        botón grande aunque el guion siga. Nada bloquea tu dibujo.
      </p>

      <div className="drawing-actions drawing-actions--top">
        {!complete ? (
          <>
            {!state.running ? (
              <button
                type="button"
                className="button button--primary"
                onClick={handleStart}
                disabled={state.scriptComplete}
              >
                Comenzar el guion
              </button>
            ) : (
              <button
                type="button"
                className="button button--secondary"
                onClick={handlePause}
              >
                Pausar
              </button>
            )}
            <button
              type="button"
              className="button button--secondary"
              onClick={handleRepeat}
            >
              Repetir indicación
            </button>
            <button
              type="button"
              className="button button--secondary"
              onClick={() => setState((current) => extendGuidedDrawingStep(current))}
            >
              +{GUIDED_DRAWING_EXTENSION_SECONDS} s
            </button>
            <button
              type="button"
              className="button button--secondary"
              onClick={handleReset}
            >
              Reiniciar guion
            </button>
          </>
        ) : null}
      </div>

      <section className="drawing-step" aria-labelledby="drawing-step-title">
        <p className="drawing-step__count">
          Paso {state.stepIndex + 1} de {GUIDED_DRAWING_STEPS.length}
        </p>
        <p className="drawing-step__icon" aria-hidden="true">
          <AssetGlyph asset={getAsset('game.drawing.reindeer')} label={false} />
        </p>
        <h3 id="drawing-step-title">{step.title}</h3>
        <p className="drawing-step__detail">{step.detail}</p>
      </section>

      {state.scriptComplete ? (
        <p className="game__hint" role="status">
          El guion ha terminado, pero puedes mirar tu obra y terminar cuando quieras.
        </p>
      ) : null}

      {!complete ? (
        <button
          type="button"
          className="button button--primary drawing-finish"
          onClick={handleFinish}
        >
          <span aria-hidden="true">
            <AssetGlyph asset={getAsset('game.drawing.pencil')} label={false} />
          </span>{' '}
          He terminado mi reno
        </button>
      ) : (
        <div className="game__complete" role="status">
          <p>
            <strong>¡Tu reno imposible está terminado!</strong> Ahora sí puedes abrir los
            ojos y enseñarlo.
          </p>
          <MissionCompletionAction completion={completion} />
        </div>
      )}
    </div>
  )
}
