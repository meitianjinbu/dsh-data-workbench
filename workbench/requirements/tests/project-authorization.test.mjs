import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemandStore } from '../src/commands.mjs'

const business={tenantId:'t',actorId:'b',roles:['BUSINESS'],projectIds:['p']}
const bp={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['other']}
const submit={commandId:'c',idempotencyKey:'c',demandId:'d',payload:{title:'Monthly renewal analysis',projectId:'p'}}
const advance={commandId:'a',idempotencyKey:'a',demandId:'d',expectedRevision:1,payload:{next:'ANALYZING'}}
const denied=fn=>assert.throws(fn,e=>e.code==='FORBIDDEN')
test('business cannot submit outside trusted project scope',()=>{
 const store=createDemandStore()
 denied(()=>store.submit({...business,projectIds:['other']},submit))
 assert.equal(store.eventCount(),0)
})
test('same tenant BP outside project cannot claim demand',()=>{
 const store=createDemandStore()
 store.submit(business,submit)
 denied(()=>store.advance(bp,advance))
 assert.equal(store.get(business,'d').revision,1)
 assert.equal(store.eventCount(),1)
})
test('revoked project access blocks exact idempotent replay and reads',()=>{
 const store=createDemandStore()
 store.submit(business,submit)
 const revoked={...business,projectIds:[]}
 denied(()=>store.submit(revoked,submit))
 denied(()=>store.get(revoked,'d'))
 denied(()=>store.getInitialIntake(revoked,'d'))
 denied(()=>store.events(revoked,'d'))
 assert.equal(store.eventCount(),1)
})
test('authorized project BP can claim and replay exactly once',()=>{
 const store=createDemandStore()
 store.submit(business,submit)
 const allowed={...bp,projectIds:['p']}
 const first=store.advance(allowed,advance)
 assert.deepEqual(store.advance(allowed,advance),first)
 denied(()=>store.advance(bp,advance))
 assert.equal(store.eventCount(),2)
})
