// V1.1 local diagnostic rules. No authoritative state or permission mutations.
export const transitions = {
  Demand: {
    DRAFT: ['ANALYZING', 'CANCELLED'],
    ANALYZING: ['READY_FOR_REVIEW', 'CANCELLED'],
    READY_FOR_REVIEW: ['ANALYZING', 'BASELINED', 'CANCELLED'],
    BASELINED: ['HANDED_OFF', 'FULFILLED'],
    HANDED_OFF: ['FULFILLED'],
    FULFILLED: ['CLOSED']
  },
  Issue: {
    OPEN: ['INVESTIGATING', 'DEFERRED', 'NOT_APPLICABLE'],
    INVESTIGATING: ['WAITING_DECISION', 'VERIFYING', 'DEFERRED'],
    WAITING_DECISION: ['INVESTIGATING', 'VERIFYING'],
    VERIFYING: ['RESOLVED', 'INVESTIGATING'],
    RESOLVED: ['OPEN'],
    DEFERRED: ['INVESTIGATING']
  }
}
export const requiredFields = {
  DATASET: ['grain', 'schemaRef', 'sourceBindings', 'calculation', 'quality', 'access', 'freshness'],
  METRIC: ['semanticRef', 'grain', 'calculation', 'exceptions'],
  API: ['protocol', 'request', 'response', 'auth', 'errors', 'performance', 'compatibility'],
  PUSH_SERVICE: ['trigger', 'recipient', 'message', 'deduplication', 'retry', 'compensation'],
  BI_DASHBOARD: ['semanticRefs', 'layout', 'filters', 'drilldown', 'refresh', 'access', 'failureDisplay'],
  APPLICATION_FEATURE: ['behavior', 'interaction', 'states', 'dataDependencies', 'failureHandling', 'access'],
  DATA_EXPORT: ['scope', 'snapshot', 'format', 'access', 'retention'],
  AGENT_CAPABILITY: ['semanticRefs', 'invocation', 'applicability', 'evaluation', 'access']
}
const actions = new Set(['REUSE', 'CONFIGURE', 'EXTEND', 'CREATE'])
const workScopes = new Set(['NONE', 'DATA', 'SERVICE', 'BI', 'APPLICATION', 'CONFIGURATION', 'FULFILLMENT'])
const lifecycles = new Set(['ONE_OFF', 'TIME_BOUND', 'CONTINUOUS'])
// Bound diagnostic work; this is not a quota or authorization policy.
const MAX_COMPONENTS = 128
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonempty = value => typeof value === 'string' && value.trim().length > 0
const ids = value => Array.isArray(value) && value.every(nonempty)
const ref = value => record(value) && nonempty(value.kind) && nonempty(value.id)
  && Number.isSafeInteger(value.revision) && value.revision > 0

/** Check V1.1 macro-state changes without performing them. */
export function mayTransition(kind, current, next) {
  return (transitions[kind]?.[current] || []).includes(next)
}

/**
 * Preview component work packages. This is NOT a contract gate: real tenant
 * authorization, evidence validity, independent verification, exact version
 * binding and transactional persistence remain mandatory in the domain service.
 */
export function inspectPlan(input) {
  const result = (errors, packages = []) => ({
    kind: 'NON_AUTHORITATIVE_DIAGNOSTIC',
    errors: [...new Set(errors)].sort(),
    workPackages: packages,
    planConsistent: errors.length === 0,
    canCommit: false
  })
  if (!record(input) || !Array.isArray(input.components) || !ids(input.consumptionIds)
    || !ids(input.gapIds) || !ids(input.obligationIds)) return result(['INVALID_PLAN_INPUT'])
  if (input.components.length > MAX_COMPONENTS) return result(['COMPONENT_LIMIT'])
  const errors = []
  // Diagnostic input is not an authoritative Agreement; nevertheless, an
  // empty plan or ambiguous declared reference never counts as consistent.
  if (input.components.length === 0 || input.consumptionIds.length === 0) errors.push('EMPTY_PLAN')
  for (const [items, code] of [
    [input.consumptionIds, 'DUPLICATE_CONSUMPTION'],
    [input.gapIds, 'DUPLICATE_GAP'],
    [input.obligationIds, 'DUPLICATE_OBLIGATION']
  ]) {
    if (new Set(items).size !== items.length) errors.push(code)
  }
  const seen = new Set()
  const covered = new Set()
  const edges = new Map()
  const validComponents = []
  const consumption = new Set(input.consumptionIds)
  const gaps = new Set(input.gapIds)
  const obligations = new Set(input.obligationIds)
  for (const c of input.components) {
    if (!record(c) || !nonempty(c.id) || !Number.isSafeInteger(c.revision)
      || c.revision < 1 || !Object.hasOwn(requiredFields, c.type)
      || !actions.has(c.action) || !workScopes.has(c.workScope)
      || !lifecycles.has(c.lifecycle) || !ids(c.consumptionRefs)
      || !ids(c.gapRefs) || !ids(c.dependsOn) || !ids(c.obligationIds)
      || !nonempty(c.ownerRef) || !nonempty(c.exitCondition)
      || !record(c.specification)) {
      errors.push('INVALID_COMPONENT')
      continue
    }
    if (seen.has(c.id)) errors.push('DUPLICATE_COMPONENT')
    seen.add(c.id)
    validComponents.push(c)
    if (c.consumptionRefs.length === 0
      || c.consumptionRefs.some(id => !consumption.has(id))) errors.push('CONSUMPTION_REF')
    for (const id of c.consumptionRefs) covered.add(id)
    if (c.specification.type !== c.type
      || requiredFields[c.type].some(field => !nonempty(c.specification[field]))) {
      errors.push('SPECIFICATION_INCOMPLETE')
    }
    if (c.action === 'REUSE') {
      if (!ref(c.capabilityRef) || c.workScope !== 'NONE' || c.gapRefs.length) errors.push('REUSE_BINDING')
    } else if (!c.gapRefs.length || c.workScope === 'NONE'
      || c.gapRefs.some(id => !gaps.has(id))) {
      errors.push('GAP_SCOPE')
    }
    if (!c.obligationIds.length || c.obligationIds.some(id => !obligations.has(id))) errors.push('OBLIGATION_REF')
    if (c.lifecycle !== 'ONE_OFF' && !nonempty(c.reviewPolicy)) errors.push('LIFECYCLE_REVIEW')
    edges.set(c.id, c.dependsOn)
  }
  if (input.consumptionIds.some(id => !covered.has(id))) errors.push('UNCOVERED_CONSUMPTION')
  for (const deps of edges.values()) {
    if (deps.some(id => !seen.has(id))) errors.push('DEPENDENCY_REF')
  }
  const visited = new Set()
  const stack = new Set()
  function cycle(id) {
    if (stack.has(id)) return true
    if (visited.has(id)) return false
    stack.add(id)
    for (const child of edges.get(id) || []) {
      if (cycle(child)) return true
    }
    stack.delete(id)
    visited.add(id)
    return false
  }
  if ([...seen].some(cycle)) errors.push('DEPENDENCY_CYCLE')
  if (errors.length) return result(errors)
  return result([], validComponents.filter(c => c.workScope !== 'NONE').map(c => ({
    componentId: c.id,
    componentRevision: c.revision,
    target: c.workScope,
    specification: c.specification,
    dependencyIds: c.dependsOn
  })))
}
/** Independent component and end-to-end consumption verdicts must all pass. */
export function consumptionAccepted(componentVerdicts, consumptionVerdicts) {
  return componentVerdicts.length > 0 && consumptionVerdicts.length > 0
    && componentVerdicts.every(value => value === 'PASS')
    && consumptionVerdicts.every(value => value === 'PASS')
}
