import { useEffect, type ReactNode } from 'react'
import { audioManager } from './audioManager'

interface Special25AudioScopeProps {
  children: ReactNode
}

/**
 * Stops day 25 music and voices when the digital special unmounts.
 *
 * The special is not a mission, so it owns a distinct scope. Leaving it stops
 * the reviewed finale music even if the child closes the view mid-track.
 */
export function Special25AudioScope({ children }: Special25AudioScopeProps) {
  useEffect(() => {
    const scope = 'special:25'
    audioManager.enterScope(scope)

    return () => {
      audioManager.exitScope(scope)
    }
  }, [])

  return <>{children}</>
}
