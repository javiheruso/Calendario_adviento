import type { MissionCompletionControl } from './useMissionCompletion'

interface MissionCompletionActionProps {
  readonly completion: MissionCompletionControl
  readonly label?: string
}

/**
 * Honest fallback for a failed completion write. It is not the normal path:
 * when persistence succeeded the game unmounts after the short confirmation.
 */
export function MissionCompletionAction({
  completion,
  label = 'Reintentar',
}: MissionCompletionActionProps) {
  if (!completion.attempted) {
    return null
  }

  return (
    <button type="button" className="button button--secondary" onClick={completion.retry}>
      {label}
    </button>
  )
}
