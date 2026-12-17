import test from 'node:test'
import assert from 'node:assert/strict'
import {createDataOSAuthority} from '../src/dataos-authority.ts'
import {createManagedAgentGrants} from '../src/dataos-managed-grants.ts'
import {createDataOSDemandRestoration} from '../src/dataos-demand-restoration.ts'

const bp={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
function setup(){
 const policyController=new AbortController(),agentController=new AbortController()
 const observations={opens:0,binds:0,disposals:0,reads:0,lease:undefined}
 const live=new Map()
 let preflight={demandId:'d',principal:bp,expiresAt:Date.now()+60000,signal:policyController.signal}
 let actual={...preflight,signal:agentController.signal}
 let binding={demandId:'d',projectId:'p',sessionId:'s'},nativeGate,sessionOverride
 const authority=createDataOSAuthority(auth=>({
  resolveDemandProductPort:async context=>auth(context),
  getDemandSession:async context=>{observations.reads++;return auth(context)?.actorId==='bp'?binding:null},
 }))
 let managed
 const restoration=createDataOSDemandRestoration(authority,()=>{
  return preflight
 },()=>actual,{
  get:id=>live.get(id),
  async resume(id,signal,setupAgent){
   observations.opens++
   if(nativeGate)await nativeGate()
   signal.throwIfAborted()
   const agent={id,session:{id:sessionOverride??id}}
   const setup=setupAgent(agent)
   signal.throwIfAborted()
   setup.commit()
   live.set(id,agent)
   const dispose=async()=>{observations.disposals++;live.delete(id);await managed.release(agent)}
   // DSH's creation-only caller cancellation is detached before the handle
   // returns; the actual Agent lifetime owns its own initialization signal.
   const initialization=new AbortController()
   const cancel=()=>initialization.abort(signal.reason)
   signal.addEventListener('abort',cancel,{once:true})
   try{
    signal.throwIfAborted()
    const result=await managed.refresh(agent,'resume',initialization.signal)
    restoration.completeCreated(agent,'resume',result)
   }catch(error){await dispose();throw error}
   finally{signal.removeEventListener('abort',cancel)}
   return {agent,dispose}
  },
 })
 managed=createManagedAgentGrants(authority,restoration.authorizeAgent,a=>live.get(a.id)===a,async(agent,peer,demand)=>{
  const lease=authority.lease(peer)
  assert.equal(demand,'d')
  assert.equal(authority.principalForContext(lease.context).actorId,'bp')
  observations.binds++;observations.lease=lease
  return {initial:Promise.resolve({status:'settled',acknowledged:1}),close:async()=>{}}
 })
 return {restoration,managed,authority,observations,live,policyController,setPreflight:g=>preflight=g,setActual:g=>actual=g,setBinding:b=>binding=b,setNativeGate:g=>nativeGate=g,setSessionOverride:id=>sessionOverride=id,grant:preflight,async close(){restoration.close();await managed.close();authority.close()}}
}

test('restore denies before native session load without explicit matching deployment authorization',async()=>{
 const f=setup()
 try{
  f.setPreflight(null)
  assert.deepEqual(await f.restoration.restore('d'),{status:'denied'})
  assert.equal(f.observations.reads,0)
  f.setPreflight({...f.grant,demandId:'wrong'})
  assert.deepEqual(await f.restoration.restore('d'),{status:'denied'})
  f.setPreflight({...f.grant,principal:{...bp,projectIds:['p','other']}})
  assert.deepEqual(await f.restoration.restore('d'),{status:'denied'})
  f.setPreflight(f.grant)
  f.setBinding({demandId:'d',projectId:'other',sessionId:'s'})
  assert.deepEqual(await f.restoration.restore('d'),{status:'denied'})
  assert.equal(f.observations.opens,0)
  assert.equal(f.observations.binds,0)
 }finally{await f.close()}
})

test('a different or missing fresh Agent grant rolls native publication back without starting recovery',async()=>{
 const f=setup()
 try{
  for(const grant of [null,{...f.grant,principal:{...bp,actorId:'other'}},{...f.grant,demandId:'other'}]){
   f.setActual(grant)
   await assert.rejects(f.restoration.restore('d'),/DATAOS_RESTORE_GRANT_DENIED/)
   assert.equal(f.live.size,0)
   assert.equal(f.observations.binds,0)
  }
  assert.equal(f.observations.disposals,3)
 }finally{await f.close()}
})

test('exact persisted session restores with a fresh scoped grant and returns native handle ownership',async()=>{
 const f=setup()
 try{
  const result=await f.restoration.restore('d')
  assert.equal(result.status,'restored')
  assert.equal(result.agent.session.id,'s')
  assert.deepEqual(await result.initial,{status:'settled',acknowledged:1})
  assert.equal(f.observations.binds,1)
  assert.deepEqual(await f.restoration.restore('d'),{status:'already-live'})
  assert.equal(f.observations.lease.signal.aborted,false)
  f.policyController.abort()
  assert.equal(f.observations.lease.signal.aborted,true)
  // A subsequent restore cannot inherit the revoked preflight decision.
  await result.close()
  assert.equal(f.live.size,0)
  assert.equal(f.observations.disposals,1)
  assert.deepEqual(await f.restoration.restore('d'),{status:'denied'})
 }finally{await f.close()}
})

test('concurrent restoration of the same bound session reserves only one native open',async()=>{
 const f=setup()
 let enter,unblock
 const entered=new Promise(r=>enter=r),blocked=new Promise(r=>unblock=r)
 f.setNativeGate(async()=>{enter();await blocked})
 try{
  const first=f.restoration.restore('d')
  await entered
  assert.deepEqual(await f.restoration.restore('d'),{status:'busy'})
  assert.equal(f.observations.opens,1)
  unblock()
  const result=await first
  assert.equal(result.status,'restored')
  await result.close()
 }finally{unblock();await f.close()}
})

test('revocation during cold native load and mismatched Session identity do not publish an Agent',async()=>{
 const f=setup()
 let enter,unblock
 const entered=new Promise(r=>enter=r),blocked=new Promise(r=>unblock=r)
 f.setNativeGate(async()=>{enter();await blocked})
 try{
  f.setSessionOverride('different')
  const first=f.restoration.restore('d')
  await entered
  unblock()
  await assert.rejects(first,/DATAOS_RESTORE_SESSION_MISMATCH/)
  assert.equal(f.live.size,0)
  f.setSessionOverride(undefined)
  let enteredAgain,unblockAgain
  const e=new Promise(r=>enteredAgain=r),b=new Promise(r=>unblockAgain=r)
  f.setNativeGate(async()=>{enteredAgain();await b})
  const revoked=f.restoration.restore('d')
  await e
  f.policyController.abort()
  unblockAgain()
  await assert.rejects(revoked,{name:'AbortError'})
  assert.equal(f.live.size,0)
  assert.equal(f.observations.binds,0)
 }finally{unblock();await f.close()}
})
