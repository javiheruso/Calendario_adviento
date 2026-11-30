import { getAsset, type AssetId } from '../domain/assets'
import { getDayStatus, getTodayMissionDay, isDayReleased } from '../domain/calendar'
import { getMission } from '../domain/missions'
import { isSpecial25Available } from '../domain/special25'
import type {
  AppConfig,
  CalendarAccess,
  DayStatus,
  MissionDay,
  ProgressState,
} from '../domain/types'
import { MISSION_DAYS } from '../domain/types'
import { AssetGlyph } from './AssetGlyph'

const STATUS_LABELS: Record<DayStatus, string> = {
  locked: 'Bloqueada',
  available: 'Disponible',
  'mission-complete': 'Misión superada',
  'gift-found': 'Regalo encontrado',
}

function DoorIcon({ status, illustration }: { status: DayStatus; illustration: AssetId }) {
  if (status === 'gift-found') {
    return <AssetGlyph asset={getAsset('ui.star')} label={false} />
  }

  if (status === 'locked') {
    return <AssetGlyph asset={getAsset('ui.lock')} label={false} />
  }

  if (status === 'mission-complete') {
    return <AssetGlyph asset={getAsset('ui.gift')} label={false} />
  }

  return <AssetGlyph asset={getAsset(illustration)} label={false} />
}

interface CalendarGridProps {
  progress: ProgressState
  config: AppConfig
  access: CalendarAccess
  now: Date
  onOpenDay: (day: MissionDay) => void
  onOpenSpecial: () => void
}

export function CalendarGrid({
  progress,
  config,
  access,
  now,
  onOpenDay,
  onOpenSpecial,
}: CalendarGridProps) {
  const today = getTodayMissionDay(now)
  const seasonNotStarted = !access.adultPreview && !isDayReleased(1, now)
  const specialAvailable = isSpecial25Available(now, access.adultPreview)

  return (
    <section className="calendar" aria-labelledby="calendar-title">
      <figure className="calendar__banner">
        <AssetGlyph
          asset={getAsset('ui.frame.calendar')}
          label={false}
          className="calendar__banner-image"
          priority
        />
      </figure>
      <h2 id="calendar-title" tabIndex={-1}>
        Las 24 puertas
      </h2>

      {seasonNotStarted ? (
        <p className="calendar__note">Las puertas se abrirán el 1 de diciembre de 2026.</p>
      ) : null}

      <ul className="calendar__grid">
        {MISSION_DAYS.map((day) => {
          const mission = getMission(day)

          if (!mission) {
            return null
          }

          const status = getDayStatus(day, progress, config, access, now)
          const locked = status === 'locked'
          const isToday = today === day
          const label = `Día ${day}${isToday ? ' (hoy)' : ''}: ${mission.title}. ${STATUS_LABELS[status]}.`

          return (
            <li key={day}>
              <button
                type="button"
                className={`door door--${status}${isToday ? ' door--today' : ''}`}
                data-day={day}
                disabled={locked}
                aria-label={label}
                onClick={() => onOpenDay(day)}
              >
                <span className="door__art" aria-hidden="true">
                  <AssetGlyph
                    asset={getAsset(locked ? 'ui.door.closed' : 'ui.door.open')}
                    label={false}
                  />
                </span>
                {isToday ? (
                  <span className="door__today" aria-hidden="true">
                    Hoy
                  </span>
                ) : null}
                <span className="door__number" aria-hidden="true">
                  {day}
                </span>
                <span className="door__icon" aria-hidden="true">
                  <DoorIcon status={status} illustration={mission.illustration} />
                </span>
                <span className="door__state" aria-hidden="true">
                  {STATUS_LABELS[status]}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <section className="special25-spotlight" aria-labelledby="special25-spotlight-title">
        <div className="special25-spotlight__art" aria-hidden="true">
          <AssetGlyph asset={getAsset('special25.envelope')} label={false} />
        </div>
        <div className="special25-spotlight__body">
          <p className="special25-spotlight__eyebrow">25 de diciembre</p>
          <h3 id="special25-spotlight-title">El sobre mágico de Trasto</h3>
          <p>
            Un recuerdo digital independiente de las 24 misiones. No necesita estrellas y
            no cambia el calendario.
          </p>
          <button
            type="button"
            className="button button--secondary"
            data-special25
            disabled={!specialAvailable}
            onClick={onOpenSpecial}
          >
            {specialAvailable
              ? 'Abrir el sobre mágico'
              : 'Se abrirá el 25 de diciembre'}
          </button>
        </div>
      </section>
    </section>
  )
}
