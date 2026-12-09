import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createSqliteDemandStore } from '../src/sqlite-commands.mjs'

const business = { tenantId: 'a', actorId: 'requester', roles: ['BUSINESS'] }
const bp = { tenantId: 'a', actorId: 'bp', roles: ['DATA_BP'] }
const alien = { tenantId: 'b', actorId: 'bp', roles: ['DATA_BP'] }
const input = { commandId: 'c1', idempotencyKey: 'k1', demandId: 'd1', payload: { title: 'Renewal analysis' } }
const advance = { commandId: 'c2', idempotencyKey: 'k2', demandId: 'd1', expectedRevision: 1, payload: { next: 'ANALYZING' } }
const rejects = (code, fn) => assert.throws(fn, e => e.code === code)

test('DB01/05/09 file SQLite persists demand, receipt and outbox across reopen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'requirement-'))
  const path = join(dir, 'requirements.db')
  let store
  try {
    store = createSqliteDemandStore(path)
    const first = store.submit(business, input)
    assert.equal(first.demand.status, 'DRAFT')
    store.close()
    store = createSqliteDemandStore(path)
    assert.deepEqual(store.submit(business, input), first)
    assert.deepEqual(store.get(business, 'd1'), first.demand)
    assert.equal(store.events(business, 'd1').length, 1)
    rejects('IDEMPOTENCY_CONFLICT', () => store.submit(business, { ...input, payload: { title: 'changed' } }))
  } finally { store?.close(); rmSync(dir, { recursive: true, force: true }) }
})

test('DB06/07 stale revisions and cross tenant access fail without mutation', () => {
  const store = createSqliteDemandStore(':memory:')
  try {
    store.submit(business, input)
    rejects('NOT_FOUND', () => store.get(alien, 'd1'))
    rejects('NOT_FOUND', () => store.advance(alien, advance))
    assert.equal(store.advance(bp, advance).demand.revision, 2)
    rejects('REVISION_CONFLICT', () => store.advance(bp, { ...advance, commandId: 'c3', idempotencyKey: 'k3', payload: { next: 'READY_FOR_REVIEW' } }))
    assert.equal(store.events(business, 'd1').length, 2)
    rejects('FORBIDDEN', () => store.get({ ...business, actorId: 'other' }, 'd1'))
    rejects('FORMAL_GATE_UNAVAILABLE', () => store.advance(bp, { ...advance, commandId: 'c4', idempotencyKey: 'k4', expectedRevision: 2, payload: { next: 'BASELINED' } }))
  } finally { store.close() }
})

test('DB04/13 actual database write failure rolls back demand and receipt', () => {
  const dir = mkdtempSync(join(tmpdir(), 'requirement-'))
  const path = join(dir, 'requirements.db')
  let store, inspector
  try {
    store = createSqliteDemandStore(path)
    inspector = new DatabaseSync(path)
    inspector.exec("CREATE TRIGGER fail_outbox BEFORE INSERT ON outbox_event BEGIN SELECT RAISE(ABORT, 'injected failure'); END;")
    assert.throws(() => store.submit(business, input), /injected failure/)
    rejects('NOT_FOUND', () => store.get(business, 'd1'))
    assert.equal(inspector.prepare('SELECT count(*) AS n FROM command_receipt').get().n, 0)
    inspector.exec('DROP TRIGGER fail_outbox')
    assert.equal(store.submit(business, input).demand.revision, 1)
    assert.equal(store.events(business, 'd1').length, 1)
  } finally { inspector?.close(); store?.close(); rmSync(dir, { recursive: true, force: true }) }
})
