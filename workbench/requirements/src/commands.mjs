/** V1.1 pre-baseline commands. Identity must be provided by a trusted host. */
import { createHash, randomUUID } from 'node:crypto'
import { mayTransition } from './domain.mjs'

const copy = value => structuredClone(value)
const hasText = value => typeof value === 'string' && value.trim().length > 0
const isObject = value => typeof value === 'object' && value !== null && !Array.isArray(value)
const allowed = (value, keys) => Object.keys(value).every(key => keys.includes(key))
const formalTransitions = new Set(['BASELINED', 'HANDED_OFF', 'FULFILLED', 'CLOSED'])

/** Domain-coded error, not a substitute for HTTP status or identity middleware. */
export class DemandCommandError extends Error {
  constructor(code, detail) {
    super(detail || code)
    this.name = 'DemandCommandError'
    this.code = code
  }
}
function fail(code) { throw new DemandCommandError(code) }
function principalOf(principal) {
  if (!isObject(principal) || !hasText(principal.tenantId)
    || !hasText(principal.actorId) || !Array.isArray(principal.roles)
    || principal.roles.length === 0 || !principal.roles.every(hasText)) fail('UNAUTHENTICATED')
  return principal
}
function requires(principal, role) {
  if (!principal.roles.includes(role)) fail('FORBIDDEN')
}
// Transitional compatibility: unscoped legacy callers are not qualified for R1 acceptance.
function authorizeProject(principal, projectId) {
  if (principal.projectIds === undefined) return
  if (!Array.isArray(principal.projectIds) || !hasText(projectId)
      || !principal.projectIds.every(hasText) || !principal.projectIds.includes(projectId)) fail('FORBIDDEN')
}
function envelope(input, expectedRevision) {
  if (!isObject(input) || !hasText(input.commandId) || !hasText(input.idempotencyKey)
    || !hasText(input.demandId) || !isObject(input.payload)) fail('INVALID_INPUT')
  if (expectedRevision && (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 1)) {
    fail('INVALID_INPUT')
  }
}
function requestFingerprint(kind, principal, input) {
  const bytes = JSON.stringify({
    kind,
    actorId: principal.actorId,
    commandId: input.commandId,
    demandId: input.demandId,
    expectedRevision: input.expectedRevision ?? null,
    payload: input.payload,
  })
  return createHash('sha256').update(bytes).digest('hex')
}

/**
 * Temporary synchronous store for test-first command semantics only.
 * All methods are intentionally local; caller must obtain Principal from a
 * trusted identity service rather than allowing a model to supply one.
 */
export function createDemandStore(persistence) {
  const demands = new Map()
  const receipts = new Map()
  const outbox = new Map()
  const intakes = new Map()
  const keyOf = (tenantId, demandId) => JSON.stringify([tenantId, demandId])
  const receiptKey = (tenantId, idempotencyKey) => JSON.stringify([tenantId, idempotencyKey])
  const storage = persistence ?? {
    getDemand: (tenant, id) => demands.get(keyOf(tenant, id)),
    saveDemand: demand => demands.set(keyOf(demand.tenantId, demand.demandId), copy(demand)),
    getReceipt: (tenant, key) => receipts.get(receiptKey(tenant, key)),
    saveReceipt: (tenant, key, receipt) => receipts.set(receiptKey(tenant, key), copy(receipt)),
    appendEvent: event => {
      const key = keyOf(event.tenantId, event.demandId)
      const events = outbox.get(key) || []
      events.push(copy(event))
      outbox.set(key, events)
    },
    saveInitialIntake: (tenant, id, intake) => intakes.set(keyOf(tenant, id), copy(intake)),
    getInitialIntake: (tenant, id) => intakes.get(keyOf(tenant, id)) ?? null,
    getEvents: (tenant, id) => outbox.get(keyOf(tenant, id)) || [],
    eventCount: () => [...outbox.values()].reduce((total, events) => total + events.length, 0),
    transaction: fn => fn(),
  }
  const load = (principal, demandId) => {
    const demand = storage.getDemand(principal.tenantId, demandId)
    if (!demand) fail('NOT_FOUND')
    authorizeProject(principal, demand.projectId)
    return demand
  }
  const authorizeRead = (principal, demand) => {
    if (principal.actorId !== demand.requesterId
      && !(principal.roles.includes('DATA_BP') && principal.actorId === demand.bpId)) {
      fail('FORBIDDEN')
    }
  }
  function replayOrNew(kind, principal, input) {
    const key = input.idempotencyKey
    const fingerprint = requestFingerprint(kind, principal, input)
    const previous = storage.getReceipt(principal.tenantId, key)
    if (previous) {
      if (previous.actorId !== principal.actorId) fail('FORBIDDEN')
      if (previous.fingerprint !== fingerprint) fail('IDEMPOTENCY_CONFLICT')
      return { replay: copy(previous.response), key, fingerprint }
    }
    return { key, fingerprint }
  }
  function commit(receipt, response, demand, intake = null) {
    storage.saveDemand(demand)
    if (intake !== null) storage.saveInitialIntake(demand.tenantId, demand.demandId, intake)
    storage.appendEvent(response.event)
    storage.saveReceipt(demand.tenantId, receipt.key, {
      actorId: response.event.type === 'demand.created' ? demand.requesterId : demand.bpId,
      fingerprint: receipt.fingerprint, response: copy(response),
    })
    return copy(response)
  }
  function makeEvent(type, principal, demand, payload, commandId) {
    return {
      eventId: randomUUID(),
      tenantId: principal.tenantId,
      demandId: demand.demandId,
      aggregateRevision: demand.revision,
      type,
      occurredAt: new Date().toISOString(),
      causationId: commandId,
      payload: copy(payload),
    }
  }
  const commands = {
    /** Create D01 Draft without asking business for table names or implementation metadata. */
    submit(rawPrincipal, input) {
      const principal = principalOf(rawPrincipal)
      envelope(input, false)
      requires(principal, 'BUSINESS')
      authorizeProject(principal, input.payload.projectId)
      const receipt = replayOrNew('submit', principal, input)
      if (receipt.replay) return receipt.replay
      if (!allowed(input.payload, ['title', 'projectId', 'intake'])
        || !hasText(input.payload.title)
        || (input.payload.projectId !== undefined && input.payload.projectId !== null
          && !hasText(input.payload.projectId))) fail('INVALID_INPUT')
      const intake = input.payload.intake ?? null
      if (intake !== null && (!isObject(intake) || !hasText(intake.message)
        || !Array.isArray(intake.sourceRefs) || !Array.isArray(intake.attachments))) fail('INVALID_INTAKE')
      if (storage.getDemand(principal.tenantId, input.demandId)) fail('ALREADY_EXISTS')
      const demand = {
        id: input.demandId,
        demandId: input.demandId,
        tenantId: principal.tenantId,
        revision: 1,
        projectId: input.payload.projectId ?? null,
        requesterId: principal.actorId,
        bpId: null,
        title: input.payload.title,
        status: 'DRAFT',
        route: null,
        depth: null,
        demandType: null,
      }
      const event = makeEvent('demand.created', principal, demand, {
        title: demand.title, requesterId: demand.requesterId, projectId: demand.projectId,
      }, input.commandId)
      return commit(receipt, { demand, event }, demand, intake)
    },
    /** BP-owned pre-baseline state movements. Formal release states are disabled. */
    advance(rawPrincipal, input) {
      const principal = principalOf(rawPrincipal)
      envelope(input, true)
      requires(principal, 'DATA_BP')
      const current = load(principal, input.demandId)
      if (current.bpId !== null && current.bpId !== principal.actorId) fail('FORBIDDEN')
      const receipt = replayOrNew('advance', principal, input)
      if (receipt.replay) return receipt.replay
      if (!allowed(input.payload, ['next']) || !hasText(input.payload.next)) fail('INVALID_INPUT')
      if (formalTransitions.has(input.payload.next)) fail('FORMAL_GATE_UNAVAILABLE')
      if (input.expectedRevision !== current.revision) fail('REVISION_CONFLICT')
      if (!mayTransition('Demand', current.status, input.payload.next)) fail('INVALID_TRANSITION')
      const demand = {
        ...current,
        status: input.payload.next,
        revision: current.revision + 1,
        bpId: current.bpId ?? principal.actorId,
      }
      const event = makeEvent('demand.status_changed', principal, demand,
        { previous: current.status, next: demand.status, bpId: demand.bpId }, input.commandId)
      return commit(receipt, { demand, event }, demand)
    },
    get(rawPrincipal, demandId) {
      const principal = principalOf(rawPrincipal)
      if (!hasText(demandId)) fail('INVALID_INPUT')
      const demand = load(principal, demandId)
      authorizeRead(principal, demand)
      return copy(demand)
    },
    getInitialIntake(rawPrincipal, demandId) {
      const principal = principalOf(rawPrincipal)
      if (!hasText(demandId)) fail('INVALID_INPUT')
      authorizeRead(principal, load(principal, demandId))
      return copy(storage.getInitialIntake(principal.tenantId, demandId))
    },
    events(rawPrincipal, demandId) {
      const principal = principalOf(rawPrincipal)
      if (!hasText(demandId)) fail('INVALID_INPUT')
      authorizeRead(principal, load(principal, demandId))
      return copy(storage.getEvents(principal.tenantId, demandId))
    },
    eventCount() {
      return storage.eventCount()
    },
  }
  return {
    ...commands,
    submit: (...args) => storage.transaction(() => commands.submit(...args)),
    advance: (...args) => storage.transaction(() => commands.advance(...args)),
  }
}
