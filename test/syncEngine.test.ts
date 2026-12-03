import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { updateDaySettings } from '../src/domain/config'
import {
  createEmptySyncSnapshot,
  mergeSyncSnapshots,
  projectSyncSnapshot,
  replaceSyncDayConfig,
  resolveSyncConflictDay,
  type SyncSnapshot,
} from '../src/domain/sync'
import {
  runSyncAttempt,
  type SyncAttemptTransport,
  type SyncRemoteRecord,
} from '../src/domain/syncEngine'
import { confirmGiftFound, createEmptyProgress } from '../src/domain/progress'
import type { AppState, MissionDay } from '../src/domain/types'
import { createInitialState } from '../src/storage/localState'
import {
  createEmptySyncMetadata,
  recordSyncConflicts,
  type StoredSyncConflict,
} from '../src/storage/syncMetadata'

const FIRST = '2026-12-01T10:00:00.000Z'
const LATER = '2026-12-01T12:00:00.000Z'

function stateWithGift(day: MissionDay, at: string): AppState {
  const initial = createInitialState()

  return {
    ...initial,
    progress: confirmGiftFound(
      createEmptyProgress(),
      day,
      new Date(at),
    ),
  }
}

function remoteStateWithConfiguredDay(): AppState {
  const initial = createInitialState()

  return {
    ...initial,
    config: updateDaySettings(initial.config, 5, {
      hints: { main: 'Pista remota', location: 'Ayuda remota' },
      hidingSpot: 'Caja remota',
    }),
  }
}

function localSnapshot(state: AppState): SyncSnapshot {
  return projectSyncSnapshot(state, {})
}

interface FakeTransportOptions {
  readonly readRemote: () => Promise<SyncRemoteRecord | null>
  readonly applyRemote: (
    expectedRevision: number,
    snapshot: SyncSnapshot,
  ) => Promise<SyncRemoteRecord>
}

function transport(options: FakeTransportOptions): SyncAttemptTransport {
  return {
    readRemote: options.readRemote,
    applyRemote: options.applyRemote,
  }
}

test('a local star added during the remote read is re-read and pushed', async () => {
  let local = localSnapshot(createInitialState())
  const sent: SyncSnapshot[] = []
  const remote = createEmptySyncSnapshot()

  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => {
        // Simulate the child earning a star while the fetch is in flight.
        local = localSnapshot(stateWithGift(1, FIRST))
        return { revision: 1, snapshot: remote }
      },
      applyRemote: async (expectedRevision, snapshot) => {
        sent.push(snapshot)
        return { revision: expectedRevision + 1, snapshot }
      },
    }),
    getLocalStatus: () => 'valid',
    getCurrentLocal: () => local,
    getBaseSnapshot: () => null,
    applyLocal: (snapshot) => {
      local = snapshot
      return true
    },
  })

  assert.equal(outcome.kind, 'synced')
  assert.equal(sent.length, 1)
  assert.equal(sent[0].progress[1].giftFoundAt, FIRST)
  assert.equal(outcome.kind === 'synced' && outcome.pending, false)
})

test('a local star added while the push is in flight is reconciled and stays pending', async () => {
  let local = localSnapshot(stateWithGift(1, FIRST))
  const sent: SyncSnapshot[] = []
  const remote = createEmptySyncSnapshot()

  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => ({ revision: 1, snapshot: remote }),
      applyRemote: async (expectedRevision, snapshot) => {
        sent.push(snapshot)
        // Simulate a second star earned after the request was sent but before
        // it returned.
        const base = stateWithGift(1, FIRST)
        local = localSnapshot({
          ...base,
          progress: confirmGiftFound(base.progress, 2, new Date(LATER)),
        })
        return { revision: expectedRevision + 1, snapshot }
      },
    }),
    getLocalStatus: () => 'valid',
    getCurrentLocal: () => local,
    getBaseSnapshot: () => null,
    applyLocal: (snapshot) => {
      local = snapshot
      return true
    },
  })

  assert.equal(outcome.kind, 'synced')
  assert.equal(sent[0].progress[1].giftFoundAt, FIRST)
  assert.equal(sent[0].progress[2].giftFoundAt, null)
  assert.equal(
    outcome.kind === 'synced' && outcome.pending,
    true,
  )
  assert.equal(
    outcome.kind === 'synced' && outcome.snapshot.progress[2].giftFoundAt,
    LATER,
  )
})

test('an invalid local snapshot stops before reading or writing the remote', async () => {
  const remoteSnapshot = localSnapshot(remoteStateWithConfiguredDay())
  let readCalls = 0
  let applyCalls = 0
  let localApplyCalls = 0

  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => {
        readCalls += 1
        return { revision: 7, snapshot: remoteSnapshot }
      },
      applyRemote: async () => {
        applyCalls += 1
        return { revision: 8, snapshot: remoteSnapshot }
      },
    }),
    getLocalStatus: () => 'invalid',
    getCurrentLocal: () => createEmptySyncSnapshot(),
    // Even with previous metadata/base, the invalid local copy must not merge.
    getBaseSnapshot: () => remoteSnapshot,
    applyLocal: () => {
      localApplyCalls += 1
      return true
    },
  })

  assert.equal(outcome.kind, 'local-invalid')
  assert.equal(readCalls, 0)
  assert.equal(applyCalls, 0)
  assert.equal(localApplyCalls, 0)
  assert.equal(remoteSnapshot.days[5].hints.main, 'Pista remota')
  assert.equal(remoteSnapshot.days[5].hidingSpot, 'Caja remota')
})

test('persisted conflicts with a missing local snapshot never merge or push remote data', async () => {
  const remoteState: AppState = {
    ...createInitialState(),
    config: updateDaySettings(createInitialState().config, 7, {
      hints: { main: 'Remota 7', location: 'Ayuda remota 7' },
      hidingSpot: 'Caja remota 7',
    }),
  }
  const remoteSnapshot = projectSyncSnapshot(remoteState, {})
  let readCalls = 0
  let applyCalls = 0
  let localApplyCalls = 0

  // The boolean represents persisted metadata.conflicts (for example day 5)
  // detected earlier against a valid local snapshot that no longer exists.
  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => {
        readCalls += 1
        return { revision: 9, snapshot: remoteSnapshot }
      },
      applyRemote: async (expectedRevision, snapshot) => {
        applyCalls += 1
        return { revision: expectedRevision + 1, snapshot }
      },
    }),
    getLocalStatus: () => 'missing',
    getCurrentLocal: () => createEmptySyncSnapshot(),
    getBaseSnapshot: () => remoteSnapshot,
    hasPendingConflicts: () => true,
    applyLocal: () => {
      localApplyCalls += 1
      return true
    },
  })

  assert.equal(outcome.kind, 'local-invalid')
  assert.equal(
    outcome.kind === 'local-invalid' && outcome.localStatus,
    'missing',
  )
  assert.equal(readCalls, 0)
  assert.equal(applyCalls, 0)
  assert.equal(localApplyCalls, 0)
  // Non-conflicting remote configuration stays untouched until recovery.
  assert.equal(remoteSnapshot.days[7].hints.main, 'Remota 7')
  assert.equal(remoteSnapshot.days[7].hidingSpot, 'Caja remota 7')
})

test('missing local data and an empty cloud stay empty without writes', async () => {
  let readCalls = 0
  let applyCalls = 0
  let localApplyCalls = 0

  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => {
        readCalls += 1
        return null
      },
      applyRemote: async () => {
        applyCalls += 1
        return { revision: 1, snapshot: createEmptySyncSnapshot() }
      },
    }),
    getLocalStatus: () => 'missing',
    getCurrentLocal: () => createEmptySyncSnapshot(),
    getBaseSnapshot: () => null,
    applyLocal: () => {
      localApplyCalls += 1
      return true
    },
  })

  assert.equal(outcome.kind, 'no-data')
  assert.equal(readCalls, 1)
  assert.equal(applyCalls, 0)
  assert.equal(localApplyCalls, 0)
})

test('a new device with missing local data pulls a non-empty remote automatically', async () => {
  let local: SyncSnapshot | null = null
  const remoteSnapshot = localSnapshot(remoteStateWithConfiguredDay())
  let pushCalls = 0

  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => ({ revision: 4, snapshot: remoteSnapshot }),
      applyRemote: async (expectedRevision, snapshot) => {
        pushCalls += 1
        return { revision: expectedRevision + 1, snapshot }
      },
    }),
    getLocalStatus: () => (local === null ? 'missing' : 'valid'),
    getCurrentLocal: () => local ?? createEmptySyncSnapshot(),
    getBaseSnapshot: () => null,
    applyLocal: (snapshot) => {
      local = snapshot
      return true
    },
  })

  assert.equal(outcome.kind, 'synced')
  assert.equal(pushCalls, 0)
  assert.equal(
    outcome.kind === 'synced' ? outcome.snapshot.days[5].hints.main : null,
    'Pista remota',
  )
  assert.equal(
    outcome.kind === 'synced' ? outcome.snapshot.days[5].hidingSpot : null,
    'Caja remota',
  )
})

test('an empty remote row does not seed defaults into a new device', async () => {
  let localApplyCalls = 0

  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => ({
        revision: 2,
        snapshot: createEmptySyncSnapshot(),
      }),
      applyRemote: async (expectedRevision, snapshot) => ({
        revision: expectedRevision + 1,
        snapshot,
      }),
    }),
    getLocalStatus: () => 'missing',
    getCurrentLocal: () => createEmptySyncSnapshot(),
    getBaseSnapshot: () => null,
    applyLocal: () => {
      localApplyCalls += 1
      return true
    },
  })

  assert.equal(outcome.kind, 'no-data')
  assert.equal(localApplyCalls, 0)
})

test('an empty cloud plus non-empty local pushes automatically after the optional backup', async () => {
  const local = localSnapshot(stateWithGift(4, FIRST))
  const calls: string[] = []

  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => null,
      applyRemote: async (expectedRevision, snapshot) => {
        calls.push('push')
        return { revision: expectedRevision + 1, snapshot }
      },
    }),
    getLocalStatus: () => 'valid',
    getCurrentLocal: () => local,
    getBaseSnapshot: () => null,
    beforeFirstPush: () => {
      calls.push('backup')
      // A blocked download must never stop the first push.
      throw new Error('download-blocked')
    },
    applyLocal: () => true,
  })

  assert.equal(outcome.kind, 'synced')
  assert.deepEqual(calls, ['backup', 'push'])
  assert.equal(outcome.kind === 'synced' && outcome.pending, false)
})

test('an empty cloud plus defaults-only local stays empty without pushing', async () => {
  let applyCalls = 0
  let backupCalls = 0

  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => null,
      applyRemote: async (expectedRevision, snapshot) => {
        applyCalls += 1
        return { revision: expectedRevision + 1, snapshot }
      },
    }),
    getLocalStatus: () => 'valid',
    getCurrentLocal: () => localSnapshot(createInitialState()),
    getBaseSnapshot: () => null,
    beforeFirstPush: () => {
      backupCalls += 1
    },
    applyLocal: () => true,
  })

  assert.equal(outcome.kind, 'no-data')
  assert.equal(applyCalls, 0)
  assert.equal(backupCalls, 0)
})

test('an existing remote never triggers the first-push backup', async () => {
  let backupCalls = 0
  const remoteSnapshot = localSnapshot(remoteStateWithConfiguredDay())

  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => ({ revision: 3, snapshot: remoteSnapshot }),
      applyRemote: async (expectedRevision, snapshot) => ({
        revision: expectedRevision + 1,
        snapshot,
      }),
    }),
    getLocalStatus: () => 'valid',
    getCurrentLocal: () => localSnapshot(createInitialState()),
    getBaseSnapshot: () => null,
    beforeFirstPush: () => {
      backupCalls += 1
    },
    applyLocal: () => true,
  })

  assert.equal(outcome.kind, 'synced')
  assert.equal(backupCalls, 0)
})

test('a revision conflict is reported for a caller retry', async () => {
  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => ({
        revision: 3,
        snapshot: createEmptySyncSnapshot(),
      }),
      applyRemote: async () => {
        throw { code: '40001', message: 'revision_conflict' }
      },
    }),
    getLocalStatus: () => 'valid',
    getCurrentLocal: () => localSnapshot(stateWithGift(3, FIRST)),
    getBaseSnapshot: () => null,
    applyLocal: () => true,
  })

  assert.equal(outcome.kind, 'revision-conflict')
})

test('first-connection conflict resolution keeps local-only days and blocks pending conflicts', async () => {
  const remoteState: AppState = {
    ...createInitialState(),
    config: updateDaySettings(createInitialState().config, 5, {
      hints: { main: 'Remota 5' },
    }),
  }
  const remoteSnapshot = projectSyncSnapshot(remoteState, {})
  const localState: AppState = {
    ...createInitialState(),
    config: updateDaySettings(
      updateDaySettings(createInitialState().config, 5, {
        hints: { main: 'Local 5' },
      }),
      7,
      {
        hints: { main: 'Solo local 7', location: 'Ayuda local 7' },
        hidingSpot: 'Caja local 7',
        manuallyUnlocked: true,
      },
    ),
  }
  let local = projectSyncSnapshot(localState, {})
  let pushCalls = 0

  const outcome = await runSyncAttempt({
    transport: transport({
      readRemote: async () => ({ revision: 9, snapshot: remoteSnapshot }),
      applyRemote: async (expectedRevision, snapshot) => {
        pushCalls += 1
        return { revision: expectedRevision + 1, snapshot }
      },
    }),
    getLocalStatus: () => 'valid',
    getCurrentLocal: () => local,
    getBaseSnapshot: () => null,
    hasPendingConflicts: () => false,
    applyLocal: (snapshot) => {
      local = snapshot
      return true
    },
  })

  assert.equal(outcome.kind, 'conflict')
  assert.equal(pushCalls, 0)

  if (outcome.kind !== 'conflict') {
    throw new Error('expected a conflict outcome')
  }

  const conflict = outcome.conflicts[0]
  assert.ok(conflict)
  assert.equal(conflict.day, 5)

  const storedConflict: StoredSyncConflict = {
    ...conflict,
    detectedAt: LATER,
  }
  const metadata = recordSyncConflicts(
    createEmptySyncMetadata('user-a'),
    outcome.remote.snapshot,
    outcome.configUpdatedAt,
    [storedConflict],
  )

  assert.deepEqual(metadata.baseSnapshot, outcome.remote.snapshot)
  assert.equal(metadata.conflicts.length, 1)

  let readCalls = 0
  const blocked = await runSyncAttempt({
    transport: transport({
      readRemote: async () => {
        readCalls += 1
        return { revision: 10, snapshot: remoteSnapshot }
      },
      applyRemote: async (expectedRevision, snapshot) => ({
        revision: expectedRevision + 1,
        snapshot,
      }),
    }),
    getLocalStatus: () => 'valid',
    getCurrentLocal: () => local,
    getBaseSnapshot: () => metadata.baseSnapshot,
    hasPendingConflicts: () => metadata.conflicts.length > 0,
    applyLocal: () => true,
  })

  assert.equal(blocked.kind, 'conflicts-pending')
  assert.equal(readCalls, 0)

  if (!metadata.baseSnapshot) {
    throw new Error('expected the real remote base')
  }

  for (const choice of ['local', 'remote'] as const) {
    const resolution = resolveSyncConflictDay(local, conflict, choice)
    const base = replaceSyncDayConfig(
      metadata.baseSnapshot,
      5,
      conflict.remote,
    )
    const merged = mergeSyncSnapshots({
      local: resolution.snapshot,
      remote: outcome.remote.snapshot,
      base,
    })

    assert.equal(merged.conflicts.length, 0)
    assert.equal(merged.snapshot.days[7].hints.main, 'Solo local 7')
    assert.equal(merged.snapshot.days[7].hints.location, 'Ayuda local 7')
    assert.equal(merged.snapshot.days[7].hidingSpot, 'Caja local 7')
    assert.equal(merged.snapshot.days[7].manuallyUnlocked, true)
    assert.equal(
      merged.snapshot.days[5].hints.main,
      choice === 'local' ? 'Local 5' : 'Remota 5',
    )
  }
})
