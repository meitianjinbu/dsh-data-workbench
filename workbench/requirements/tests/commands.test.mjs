import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemandStore, DemandCommandError } from '../src/commands.mjs'

const requester = { tenantId: 'tenant-a', actorId: 'business-1', roles: ['BUSINESS'], projectIds: ['p-1'] }
const bp = { tenantId: 'tenant-a', actorId: 'bp-1', roles: ['DATA_BP'], projectIds: ['p-1'] }
const stranger = { tenantId: 'tenant-b', actorId: 'bp-2', roles: ['DATA_BP'], projectIds: ['p-1'] }
const create = (store, principal = requester, id = 'd-1', key = 'create-d1') =>
  store.submit(principal, {
    commandId: 'cmd-' + key, idempotencyKey: key, demandId: id,
    payload: { title: 'Business goal: battery anomaly early warning', projectId: 'p-1' }
  })
const start = (store, key = 'start') =>
  store.advance(bp, { commandId: 'cmd-' + key, idempotencyKey: key,
    demandId: 'd-1', expectedRevision: 1, payload: { next: 'ANALYZING' } })
function rejects(code, call) {
  assert.throws(call, error => error instanceof DemandCommandError && error.code === code)
}

test('T01 business submits a goal without technical fields', () => {
  const store = createDemandStore()
  const response = create(store)
  assert.equal(response.demand.status, 'DRAFT')
  assert.equal(response.demand.revision, 1)
  assert.equal(response.demand.requesterId, 'business-1')
  assert.equal(response.demand.tenantId, 'tenant-a')
  assert.equal(response.demand.title, 'Business goal: battery anomaly early warning')
  assert.equal(response.demand.bpId, null)
  assert.equal(response.event.type, 'demand.created')
  assert.equal(store.events(requester, 'd-1').length, 1)
})
test('T11 exact replay is idempotent, no duplicate revision or event', () => {
  const store = createDemandStore()
  const first = create(store)
  const replay = create(store)
  assert.deepEqual(replay, first)
  assert.equal(store.events(requester, 'd-1').length, 1)
})
test('T11 reused idempotency key with modified payload fails closed', () => {
  const store = createDemandStore()
  create(store)
  rejects('IDEMPOTENCY_CONFLICT', () => store.submit(requester, {
    commandId: 'cmd-create-d1', idempotencyKey: 'create-d1', demandId: 'd-1',
    payload: { title: 'Different requirement', projectId: 'p-1' }
  }))
  assert.equal(store.events(requester, 'd-1').length, 1)
})
test('T11 cross-tenant read and mutation are forbidden without existence leak', () => {
  const store = createDemandStore()
  create(store)
  rejects('NOT_FOUND', () => store.get(stranger, 'd-1'))
  rejects('NOT_FOUND', () => store.events(stranger, 'd-1'))
  rejects('NOT_FOUND', () => store.advance(stranger, {
    commandId: 'alien', idempotencyKey: 'alien', demandId: 'd-1',
    expectedRevision: 1, payload: { next: 'ANALYZING' }
  }))
})
test('T11 stale expected revision rejects with no state or outbox mutation', () => {
  const store = createDemandStore()
  create(store)
  const updated = start(store)
  assert.equal(updated.demand.revision, 2)
  rejects('REVISION_CONFLICT', () => store.advance(bp, {
    commandId: 'stale', idempotencyKey: 'stale', demandId: 'd-1',
    expectedRevision: 1, payload: { next: 'READY_FOR_REVIEW' }
  }))
  assert.equal(store.get(requester, 'd-1').revision, 2)
  assert.equal(store.events(requester, 'd-1').length, 2)
})
test('formal baseline cannot be produced by incomplete pre-contract slice', () => {
  const store = createDemandStore()
  create(store)
  rejects('FORMAL_GATE_UNAVAILABLE', () => store.advance(bp, {
    commandId: 'baseline', idempotencyKey: 'baseline', demandId: 'd-1',
    expectedRevision: 1, payload: { next: 'BASELINED' }
  }))
})
test('transition rejects unauthorized actor or illegal transition', () => {
  const store = createDemandStore()
  create(store)
  rejects('FORBIDDEN', () => store.advance(requester, {
    commandId: 'business-switch', idempotencyKey: 'business-switch', demandId: 'd-1',
    expectedRevision: 1, payload: { next: 'ANALYZING' }
  }))
  rejects('INVALID_TRANSITION', () => store.advance(bp, {
    commandId: 'illegal', idempotencyKey: 'illegal', demandId: 'd-1',
    expectedRevision: 1, payload: { next: 'READY_FOR_REVIEW' }
  }))
})
test('tenant isolation applies to idempotency keys and demand identifiers', () => {
  const store = createDemandStore()
  create(store)
  const other = { tenantId: 'tenant-b', actorId: 'business-b', roles: ['BUSINESS'], projectIds: ['p-1'] }
  const response = create(store, other)
  assert.equal(response.demand.tenantId, 'tenant-b')
  assert.equal(store.get(requester, 'd-1').tenantId, 'tenant-a')
  assert.equal(store.events(other, 'd-1').length, 1)
})
test('invalid command and untrusted principal input fail closed', () => {
  const store = createDemandStore()
  rejects('INVALID_INPUT', () => store.submit(requester, {
    commandId: 'empty', idempotencyKey: 'empty', demandId: 'empty',
    payload: { title: '  ', projectId: 'p-1' }
  }))
  rejects('UNAUTHENTICATED', () => store.submit({ tenantId: '', actorId: 'a', roles: ['BUSINESS'], projectIds: ['p-1'] }, {
    commandId: 'x', idempotencyKey: 'x', demandId: 'x',
    payload: { title: 'Hi' }
  }))
  assert.equal(store.eventCount(), 0)
})
test('returned snapshots are detached and cannot mutate source state', () => {
  const store = createDemandStore()
  const first = create(store)
  first.demand.title = 'corrupted'
  first.event.payload.title = 'corrupted'
  assert.equal(store.get(requester, 'd-1').title, 'Business goal: battery anomaly early warning')
  assert.equal(store.events(requester, 'd-1')[0].payload.title, 'Business goal: battery anomaly early warning')
})

test('same-tenant unrelated business actor cannot read demand or audit events', () => {
  const store = createDemandStore()
  create(store)
  const unrelated = { tenantId: 'tenant-a', actorId: 'business-2', roles: ['BUSINESS'], projectIds: ['p-1'] }
  rejects('FORBIDDEN', () => store.get(unrelated, 'd-1'))
  rejects('FORBIDDEN', () => store.events(unrelated, 'd-1'))
  assert.equal(store.get(requester, 'd-1').requesterId, 'business-1')
})
test('BP identity becomes bound after first accepted transition', () => {
  const store = createDemandStore()
  create(store)
  start(store)
  const unrelated = { tenantId: 'tenant-a', actorId: 'bp-2', roles: ['DATA_BP'], projectIds: ['p-1'] }
  rejects('FORBIDDEN', () => store.get(unrelated, 'd-1'))
  rejects('FORBIDDEN', () => store.advance(unrelated, {
    commandId: 'hijack', idempotencyKey: 'hijack', demandId: 'd-1',
    expectedRevision: 2, payload: { next: 'READY_FOR_REVIEW' }
  }))
  assert.equal(store.get(bp, 'd-1').bpId, 'bp-1')
})
