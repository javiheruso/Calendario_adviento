interface WelcomeNarrationProps {
  /** True once the child has asked for the welcome at least once. */
  readonly played: boolean
  readonly onPlay: () => void
}

/**
 * Trasto's welcome inside the main calendar view.
 *
 * It is not an independent screen: the child sees the invitation, decides when
 * to start the narration and can replay it from the same card. Playback never
 * starts on its own, so the browser autoplay policy is respected.
 */
export function WelcomeNarration({ played, onPlay }: WelcomeNarrationProps) {
  return (
    <section className="welcome-card" aria-labelledby="welcome-title">
      <div className="welcome-card__text">
        <h2 id="welcome-title">La bienvenida de Trasto</h2>
        <p>
          Trasto te cuenta cómo abrir las puertas, superar las misiones y reunir
          las 24 estrellas.
        </p>
      </div>
      <button
        type="button"
        className="button button--secondary"
        data-welcome-play
        onClick={onPlay}
      >
        {played
          ? 'Volver a escuchar la bienvenida'
          : 'Escuchar la bienvenida de Trasto'}
      </button>
    </section>
  )
}
