import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectPlan, mayTransition, consumptionAccepted } from '../src/domain.mjs'

function component(id, type, workScope, action = 'CREATE', deps = [], lifecycle = 'CONTINUOUS') {
  const required = {
    DATASET: ['grain', 'schemaRef', 'sourceBindings', 'calculation', 'quality', 'access', 'freshness'],
    BI_DASHBOARD: ['semanticRefs', 'layout', 'filters', 'drilldown', 'refresh', 'access', 'failureDisplay'],
    DATA_EXPORT: ['scope', 'snapshot', 'format', 'access', 'retention']
  }[type]
  const specification = Object.fromEntries(required.map(key => [key, 'fixture:' + key]))
  return {
    id, revision: 1, type, action, workScope,
    capabilityRef: action === 'REUSE' ? { kind: 'Capability', id: 'existing', revision: 1 } : undefined,
    consumptionRefs: ['u1'], gapRefs: action === 'REUSE' ? [] : ['g1'],
    specification: { ...specification, type }, dependsOn: deps,
    ownerRef: 'team', obligationIds: ['v1'], lifecycle,
    exitCondition: 'authorized retirement',
    ...(lifecycle === 'ONE_OFF' ? {} : { reviewPolicy: 'quarterly' })
  }
}
const data = () => component('data', 'DATASET', 'DATA')
const reuse = () => component('data', 'DATASET', 'NONE', 'REUSE')
const bi = () => component('bi', 'BI_DASHBOARD', 'BI', 'CREATE', ['data'])
const exportOnce = () => component('export', 'DATA_EXPORT', 'FULFILLMENT', 'CREATE', ['data'], 'ONE_OFF')
const inspect = components => inspectPlan({ components, consumptionIds: ['u1'], gapIds: ['g1'], obligationIds: ['v1'] })

test('data only / pure BI / data plus BI / one-off export', () => {
  for (const [components, targets] of [
    [[data()], ['DATA']],
    [[reuse(), bi()], ['BI']],
    [[data(), bi()], ['DATA', 'BI']],
    [[reuse(), exportOnce()], ['FULFILLMENT']]
  ]) {
    const result = inspect(components)
    assert.deepEqual(result.errors, [])
    assert.deepEqual(result.workPackages.map(p => p.target), targets)
    assert.equal(result.canCommit, false)
  }
})
test('cycle and dangling dependency are rejected', () => {
  const cycle = [data(), bi()]
  cycle[0].dependsOn = ['bi']
  assert.ok(inspect(cycle).errors.includes('DEPENDENCY_CYCLE'))
  const dangling = [data(), bi()]
  dangling[1].dependsOn = ['unknown']
  assert.ok(inspect(dangling).errors.includes('DEPENDENCY_REF'))
})
test('reuse requires versioned binding; new work requires a gap', () => {
  const a = reuse()
  delete a.capabilityRef
  assert.ok(inspect([a]).errors.includes('REUSE_BINDING'))
  const b = data()
  b.gapRefs = []
  assert.ok(inspect([b]).errors.includes('GAP_SCOPE'))
})
test('incomplete typed specification and uncovered consumption', () => {
  const a = bi()
  delete a.specification.filters
  assert.ok(inspect([reuse(), a]).errors.includes('SPECIFICATION_INCOMPLETE'))
  assert.ok(inspectPlan({ components: [data()], consumptionIds: ['u1', 'u2'], gapIds: ['g1'], obligationIds: ['v1'] }).errors.includes('UNCOVERED_CONSUMPTION'))
})
test('obligations and ongoing review are required', () => {
  const a = data()
  a.obligationIds = []
  delete a.reviewPolicy
  assert.ok(inspect([a]).errors.includes('OBLIGATION_REF'))
  assert.ok(inspect([a]).errors.includes('LIFECYCLE_REVIEW'))
})
test('duplicates, malformed components, malformed input fail closed', () => {
  assert.ok(inspect([data(), data()]).errors.includes('DUPLICATE_COMPONENT'))
  assert.ok(inspect([42]).errors.includes('INVALID_COMPONENT'))
  assert.deepEqual(inspectPlan({ components: 'wrong' }).errors, ['INVALID_PLAN_INPUT'])
})
test('macro and issue transitions are independent', () => {
  assert.equal(mayTransition('Demand', 'READY_FOR_REVIEW', 'BASELINED'), true)
  assert.equal(mayTransition('Demand', 'DRAFT', 'HANDED_OFF'), false)
  assert.equal(mayTransition('Issue', 'RESOLVED', 'OPEN'), true)
})
test('component pass does not guarantee consumption pass', () => {
  assert.equal(consumptionAccepted(['PASS'], ['FAIL']), false)
  assert.equal(consumptionAccepted(['PASS'], []), false)
  assert.equal(consumptionAccepted(['PASS'], ['PASS']), true)
})

test('bounded diagnostic rejects oversized component arrays without evaluating them', () => {
  const many = Array.from({ length: 129 }, (_, index) => ({ id: 'c' + index }))
  assert.deepEqual(inspectPlan({ components: many, consumptionIds: [], gapIds: [], obligationIds: [] }).errors, ['COMPONENT_LIMIT'])
})

test('misleading component PASS without consumption verdict never passes acceptance', () => {
  assert.equal(consumptionAccepted(['PASS', 'PASS'], ['UNKNOWN']), false)
  assert.equal(consumptionAccepted(['PASS', 'FAIL'], ['PASS']), false)
})

test('fail closed: an empty demand plan is not a consistent deliverable', () => {
  assert.deepEqual(inspectPlan({
    components: [], consumptionIds: [], gapIds: [], obligationIds: []
  }).errors, ['EMPTY_PLAN'])
})
test('fail closed: duplicate declared consumption IDs are ambiguous', () => {
  assert.ok(inspectPlan({
    components: [data()], consumptionIds: ['u1', 'u1'], gapIds: ['g1'], obligationIds: ['v1']
  }).errors.includes('DUPLICATE_CONSUMPTION'))
})
test('fail closed: duplicate gap or verification identifiers are ambiguous', () => {
  assert.ok(inspectPlan({
    components: [data()], consumptionIds: ['u1'], gapIds: ['g1', 'g1'], obligationIds: ['v1']
  }).errors.includes('DUPLICATE_GAP'))
  assert.ok(inspectPlan({
    components: [data()], consumptionIds: ['u1'], gapIds: ['g1'], obligationIds: ['v1', 'v1']
  }).errors.includes('DUPLICATE_OBLIGATION'))
})
