import test from 'node:test'
import assert from 'node:assert/strict'
import {createDataOSAuthority} from '../src/dataos-authority.ts'
import {createManagedAgentGrants} from '../src/dataos-managed-grants.ts'

const bp={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}}
const setup=(policy,bindAgent)=>{
 const authority=createDataOSAuthority(auth=>({resolveDemandProductPort:async context=>auth(context)}))
 const live=new Set()
 const managed=createManagedAgentGrants(authority,policy,agent=>live.has(agent),bindAgent)
 return {authority,live,managed}
}

test('deployment-owned grant is independent of browser disconnect and is revoked before cleanup',async()=>{
 const agent={session:{id:'s1'}},policySignal=new AbortController(),browser=new AbortController()
 let peer,lease,closes=0
 const {authority,live,managed}=setup(async()=>({demandId:'d',principal:bp,expiresAt:Date.now()+60000,signal:policySignal.signal}),async(a,p,d)=>{
  assert.equal(a,agent);assert.equal(d,'d');peer=p;lease=authority.lease(peer)
  return {initial:Promise.resolve({status:'settled',acknowledged:0}),close:async()=>{closes++;assert.equal(authority.principalForContext(lease.context),null)}}
 })
 try{
  live.add(agent)
  const result=await managed.refresh(agent,'startup')
  assert.equal(result.status,'granted')
  assert.equal(authority.principalForContext(lease.context).actorId,'bp')
  const browserPeer={signal:browser.signal}
  authority.bind(browserPeer,bp,Date.now()+60000)
  const browserLease=authority.lease(browserPeer)
  browser.abort()
  assert.equal(browserLease.signal.aborted,true)
  assert.equal(lease.signal.aborted,false)
  policySignal.abort()
  assert.equal(lease.signal.aborted,true)
  await managed.release(agent)
  assert.equal(closes,1)
 }finally{await managed.close();authority.close()}
})

test('late authorization cannot attach a disposed Agent and superseding grants drain in order',async()=>{
 const agent={session:{id:'s1'}},late=deferred(),started=deferred(),cleanup=deferred(),releaseStarted=deferred(),policySignal=new AbortController()
 let policyCalls=0,binds=0,closed=0
 const grant=()=>({demandId:'d',principal:bp,expiresAt:Date.now()+60000,signal:policySignal.signal})
 const {authority,live,managed}=setup(async()=>{
  if(++policyCalls===1){started.resolve();await late.promise}
  return grant()
 },async(a,p)=>{
  binds++;const lease=authority.lease(p)
  return {initial:Promise.resolve({status:'settled',acknowledged:0}),close:async()=>{
   assert.equal(lease.signal.aborted,true)
   closed++;releaseStarted.resolve();await cleanup.promise
  }}
 })
 try{
  live.add(agent)
  const first=managed.refresh(agent,'startup')
  await started.promise
  live.delete(agent)
  const disposed=managed.release(agent)
  late.resolve()
  assert.equal((await first).status,'denied')
  await disposed
  assert.equal(binds,0)
  live.add(agent)
  assert.equal((await managed.refresh(agent,'resume')).status,'granted')
  const replacement=managed.refresh(agent,'refresh')
  await releaseStarted.promise
  assert.equal(binds,1)
  cleanup.resolve()
  assert.equal((await replacement).status,'granted')
  assert.equal(binds,2)
  await managed.close()
  assert.equal(closed,2)
  assert.equal((await managed.refresh(agent,'refresh')).status,'denied')
 }finally{late.resolve();cleanup.resolve();await managed.close();authority.close()}
})

test('unscoped, non-BP and policy-denied grants never install an execution capability',async()=>{
 const agent={session:{id:'s1'}}
 let candidate=null,binds=0
 const controller=new AbortController()
 const {authority,live,managed}=setup(async()=>candidate,async()=>{binds++;throw Error('unexpected binding')})
 try{
  live.add(agent)
  assert.equal((await managed.refresh(agent,'startup')).status,'denied')
  for(const principal of [{...bp,roles:['BUSINESS']},{...bp,projectIds:['p','other']},{...bp,projectIds:[]}]){
   candidate={demandId:'d',principal,expiresAt:Date.now()+60000,signal:controller.signal}
   await assert.rejects(managed.refresh(agent,'refresh'),/DATAOS_MANAGED_SCOPE_REQUIRED/)
  }
  assert.equal(binds,0)
 }finally{await managed.close();authority.close()}
})
