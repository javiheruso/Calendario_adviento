import { useEffect, useState } from 'react'
import { playAudioAsset, playMissionSlot } from '../../audio/audioPackBridge'
import { getAsset, type AssetId } from '../../domain/assets'
import {
  FINAL_CRYSTALS,
  completeFinalCrystal,
  completedCrystalCount,
  createFinalMissionState,
  currentFinalCrystal,
  isFinalMissionComplete,
  type FinalCrystal,
} from '../../domain/games/finalMission'
import { AssetGlyph } from '../AssetGlyph'
import { MissionCompletionAction } from '../MissionCompletionAction'
import {
  useMissionCompletion,
  type MissionCompletionControl,
} from '../useMissionCompletion'
import type { MissionGameProps } from './types'
import { IntelligenceCrystal } from './finale/IntelligenceCrystal'
import { MagicCrystal } from './finale/MagicCrystal'
import { MemoryCrystal } from './finale/MemoryCrystal'

interface CrystalMeta {
  readonly title: string
  readonly offAsset: AssetId
  readonly onAsset: AssetId
}

const CRYSTAL_META: Readonly<Record<FinalCrystal, CrystalMeta>> = {
  intelligence: {
    title: 'Inteligencia',
    offAsset: 'game.final.crystal.red.off',
    onAsset: 'game.final.crystal.red.on',
  },
  memory: {
    title: 'Memoria',
    offAsset: 'game.final.crystal.blue.off',
    onAsset: 'game.final.crystal.blue.on',
  },
  magic: {
    title: 'Magia',
    offAsset: 'game.final.crystal.gold.off',
    onAsset: 'game.final.crystal.gold.on',
  },
}

/** Reviewed day 24 crystal locutions, keyed by the mission state machine. */
const CRYSTAL_AUDIO: Readonly<
  Record<FinalCrystal, { start: string; ok: string; error: string }>
> = {
  intelligence: {
    start: 'voice.trasto.day24.inteligencia-inicio',
    ok: 'voice.trasto.day24.inteligencia-ok',
    error: 'voice.trasto.day24.inteligencia-error',
  },
  memory: {
    start: 'voice.trasto.day24.memoria-inicio',
    ok: 'voice.trasto.day24.memoria-ok',
    error: 'voice.trasto.day24.memoria-error',
  },
  magic: {
    start: 'voice.trasto.day24.magia-inicio',
    ok: 'voice.trasto.day24.magia-ok',
    error: 'voice.trasto.day24.magia-error',
  },
}

/**
 * Prepared-to-flying sleigh transition. Both final images keep the same box and
 * cross-fade with a light CSS transition; no dependency or animation library is
 * used.
 */
function FinalSleigh() {
  const [flying, setFlying] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setFlying(true), 700)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div className={`finale-sleigh${flying ? ' finale-sleigh--flying' : ''}`}>
      <AssetGlyph
        asset={getAsset('game.final.sleigh.prepared')}
        label={false}
        className="finale-sleigh__image finale-sleigh__image--prepared"
        priority
      />
      <AssetGlyph
        asset={getAsset('game.final.sleigh.flying')}
        label={false}
        className="finale-sleigh__image finale-sleigh__image--flying"
        priority
      />
    </div>
  )
}

function FinalScene({ completion }: { completion: MissionCompletionControl }) {
  return (
    <section className="finale-scene finale-scene--lit" aria-labelledby="finale-scene-title">
      <FinalSleigh />
      <h3 id="finale-scene-title">¡El trineo se ha iluminado!</h3>
      <p>
        Los tres cristales brillan a la vez. Trasto ya puede volver con Papá Noel
        esta noche y recoger la sorpresa que has preparado.
      </p>
      <div className="finale-celebration" role="status">
        <p>
          <strong>¡Misión final superada!</strong> Has activado el cristal de la
          inteligencia, el de la memoria y el de la magia. Tu progreso queda
          guardado y el árbol mostrará tu estrella.
        </p>
        <p>
          El álbum de recuerdos guardará este día cuando la cámara esté disponible.
          Ahora toca descubrir la última pista y celebrarlo en familia.
        </p>
      </div>
      <p className="finale-scene__album">
        <span aria-hidden="true">
          <AssetGlyph asset={getAsset('game.final.album')} label={false} />
        </span>{' '}
        Un recuerdo más para el álbum familiar.
      </p>
      <MissionCompletionAction completion={completion} />
    </section>
  )
}

/**
 * Day 24 final mission: activate the intelligence, memory and magic crystals in
 * order. Each crystal is a self-contained game. When all three are lit, the
 * final prepared/flying sleigh scene celebrates progress and hands the child
 * back to the existing hint and gift/star flow. There is no timer.
 */
export function FinaleGame({ onComplete }: MissionGameProps) {
  const [mission, setMission] = useState(createFinalMissionState)
  const current = currentFinalCrystal(mission)
  const complete = isFinalMissionComplete(mission)
  const completion = useMissionCompletion(complete, onComplete)
  const litCount = completedCrystalCount(mission)

  useEffect(() => {
    if (current) {
      playAudioAsset(CRYSTAL_AUDIO[current].start)
    }
  }, [current])

  useEffect(() => {
    if (!complete) {
      return
    }

    playMissionSlot(24, 'launch')
    playAudioAsset('effect.sleigh')
  }, [complete])

  function solve(crystal: FinalCrystal) {
    playAudioAsset(CRYSTAL_AUDIO[crystal].ok)
    playAudioAsset('effect.crystal')
    setMission((state) => completeFinalCrystal(state, crystal))
  }

  return (
    <div className="game game--finale">
      <p className="game__lead">
        La última gran misión tiene tres cristales. Enciende uno detrás de otro: la
        inteligencia, la memoria y la magia. No hay cronómetro; puedes tomarte el
        tiempo que necesites.
      </p>

      <ol className="finale-crystals" aria-label="Los tres cristales de la misión final">
        {FINAL_CRYSTALS.map((crystal) => {
          const done = mission.completed.includes(crystal)
          const active = current === crystal
          const meta = CRYSTAL_META[crystal]

          return (
            <li
              key={crystal}
              className={`finale-crystal${done ? ' finale-crystal--complete' : ''}${
                active ? ' finale-crystal--active' : ''
              }`}
            >
              <span className="finale-crystal__glyph" aria-hidden="true">
                <AssetGlyph
                  asset={getAsset(done ? meta.onAsset : meta.offAsset)}
                  label={false}
                  className="finale-crystal__image"
                />
              </span>
              <span className="finale-crystal__label">{meta.title}</span>
              <span className="finale-crystal__state" aria-hidden="true">
                {done ? '✓' : active ? '•' : '·'}
              </span>
            </li>
          )
        })}
      </ol>

      <p className="game__status" role="status">
        Cristales encendidos: {litCount} de {FINAL_CRYSTALS.length}
      </p>

      {current === 'intelligence' ? (
        <IntelligenceCrystal onSolved={() => solve('intelligence')} />
      ) : null}
      {current === 'memory' ? (
        <MemoryCrystal onSolved={() => solve('memory')} />
      ) : null}
      {current === 'magic' ? (
        <MagicCrystal onSolved={() => solve('magic')} />
      ) : null}

      {complete ? <FinalScene completion={completion} /> : null}
    </div>
  )
}
