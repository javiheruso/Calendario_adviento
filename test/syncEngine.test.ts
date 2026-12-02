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
    mode: 'auto',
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
    mode: 'auto',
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
    mode: 'auto',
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

test('missing local data in import mode does not upload defaults', async () => {
  let readCalls = 0
  let applyCalls = 0

  const outcome = await runSyncAttempt({
    mode: 'import',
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
    applyLocal: () => true,
  })

  assert.equal(outcome.kind, 'local-invalid')
  assert.equal(readCalls, 0)
  assert.equal(applyCalls, 0)
})

test('a revision conflict is reported for a caller retry', async () => {
  const outcome = await runSyncAttempt({
    mode: 'auto',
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

test('an empty remote does not upload until the explicit import attempt', async () => {
  let applyCalls = 0
  const local = localSnapshot(stateWithGift(4, FIRST))

  const auto = await runSyncAttempt({
    mode: 'auto',
    transport: transport({
      readRemote: async () => null,
      applyRemote: async () => {
        applyCalls += 1
        return { revision: 1, snapshot: local }
      },
    }),
    getLocalStatus: () => 'valid',
    getCurrentLocal: () => local,
    getBaseSnapshot: () => null,
    applyLocal: () => true,
  })

  assert.equal(auto.kind, 'remote-missing')
  assert.equal(applyCalls, 0)

  const imported = await runSyncAttempt({
    mode: 'import',
    transport: transport({
      readRemote: async () => null,
      applyRemote: async (expectedRevision, snapshot) => {
        applyCalls += 1
        return { revision: expectedRevision + 1, snapshot }
      },
    }),
    getLocalStatus: () => 'valid',
    getCurrentLocal: () => local,
    getBaseSnapshot: () => null,
    applyLocal: () => true,
  })

  assert.equal(imported.kind, 'synced')
  assert.equal(applyCalls, 1)
  assert.equal(imported.kind === 'synced' && imported.pending, false)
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
    mode: 'auto',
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
    mode: 'auto',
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
