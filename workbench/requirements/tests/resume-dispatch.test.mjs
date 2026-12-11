import test from 'node:test'
import assert from 'node:assert/strict'
import {createResumeDispatcher,createResumeRecovery} from '../src/resume-dispatch.mjs'
test('failed or unconfirmed delivery is never acknowledged; retry retains event identity',async()=>{
 const event={eventId:'e1',sessionId:'s1',demandId:'d1',aggregateRevision:6}
 let pending=true,attempts=0
 const gateway={pendingResumeEvents:async()=>pending?[event]:[],getDemandSession:async()=>({sessionId:'s1'}),acknowledgeResume:async()=>{pending=false}}
 const dispatch=createResumeDispatcher({gateway,deliver:async e=>{
  assert.deepEqual(e,event)
  attempts++
  if(attempts===1)throw Error('offline')
  return {...e,durable:attempts===3}
 }})
 await assert.rejects(dispatch({},'d1'),/offline/)
 assert.equal(pending,true)
 await assert.rejects(dispatch({},'d1'),/RESUME_NOT_CONFIRMED/)
 assert.equal(pending,true)
 assert.deepEqual(await dispatch({},'d1'),{acknowledged:1})
 assert.deepEqual(await dispatch({},'d1'),{acknowledged:0})
})
test('binding change prevents external delivery',async()=>{
 const gateway={pendingResumeEvents:async()=>[{eventId:'e1',sessionId:'s1'}],getDemandSession:async()=>({sessionId:'s2'}),acknowledgeResume:async()=>assert.fail('ack')}
 const dispatch=createResumeDispatcher({gateway,deliver:async()=>assert.fail('deliver')})
 await assert.rejects(dispatch({},'d1'),/SESSION_BINDING_CONFLICT/)
})

test('bounded recovery discovers work without demand id and isolates failed delivery',async()=>{
 const pending=new Set(['d1','d2'])
 let offline=true
 const gateway={discoverPendingResumeDemands:async(_c,{limit})=>[...pending].slice(0,limit),
 pendingResumeEvents:async(_c,{demandId})=>pending.has(demandId)?[{eventId:demandId,sessionId:demandId,demandId}]:[],
 getDemandSession:async(_c,{demandId})=>({sessionId:demandId}),
 acknowledgeResume:async(_c,{demandId})=>pending.delete(demandId)}
 const recover=createResumeRecovery({gateway,deliver:async e=>{if(e.demandId==='d1'&&offline)throw Error('offline');return {...e,durable:true}}})
 assert.deepEqual(await recover({}),{discovered:2,acknowledged:1,failedDemandIds:['d1']})
 offline=false
 assert.deepEqual(await recover({}),{discovered:1,acknowledged:1,failedDemandIds:[]})
 assert.deepEqual(await recover({}),{discovered:0,acknowledged:0,failedDemandIds:[]})
 const controller=new AbortController();controller.abort()
 await assert.rejects(recover({},{signal:controller.signal}),{name:'AbortError'})
})
