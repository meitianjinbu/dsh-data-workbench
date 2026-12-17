import test from 'node:test'
import assert from 'node:assert/strict'
import {createDataOSAuthority} from '../src/dataos-authority.ts'
import {createManagedAgentGrants} from '../src/dataos-managed-grants.ts'
import {createDataOSDemandRestoration} from '../src/dataos-demand-restoration.ts'

const bp={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
function setup(){
 const policyController=new AbortController(),agentController=new AbortController()
 const observations={opens:0,binds:0,disposals:0,reads:0}
 const live=new Map()
 let preflight={demandId:'d',principal:bp,expiresAt:Date.now()+60000,signal:policyController.signal}
 let actual={...preflight,signal:agentController.signal}
 let binding={demandId:'d',projectId:'p',sessionId:'s'}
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
   const agent={id,session:{id}}
   const setup=setupAgent(agent)
   signal.throwIfAborted()
   setup.commit()
   live.set(id,agent)
   const dispose=async()=>{observations.disposals++;live.delete(id);await managed.release(agent)}
   try{
    const result=await managed.refresh(agent,'resume',signal)
    restoration.completeCreated(agent,'resume',result)
   }catch(error){await dispose();throw error}
   return {agent,dispose}
  },
 })
 managed=createManagedAgentGrants(authority,restoration.authorizeAgent,a=>live.get(a.id)===a,async(agent,peer,demand)=>{
  const lease=authority.lease(peer)
  assert.equal(demand,'d')
  assert.equal(authority.principalForContext(lease.context).actorId,'bp')
  observations.binds++
  return {initial:Promise.resolve({status:'settled',acknowledged:1}),close:async()=>{}}
 })
 return {restoration,managed,authority,observations,live,policyController,setPreflight:g=>preflight=g,setActual:g=>actual=g,setBinding:b=>binding=b,grant:preflight,async close(){restoration.close();await managed.close();authority.close()}}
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
  f.policyController.abort()
  // A subsequent refresh cannot inherit the revoked preflight decision.
  await result.close()
  assert.equal(f.live.size,0)
  assert.equal(f.observations.disposals,1)
  assert.deepEqual(await f.restoration.restore('d'),{status:'denied'})
 }finally{await f.close()}
})
