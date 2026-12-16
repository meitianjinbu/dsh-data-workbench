import test from 'node:test'
import assert from 'node:assert/strict'
import {createResumeDispatcher,createResumeRecovery,createResumeWakeController,createCollaborationResumeHost} from '../src/resume-dispatch.mjs'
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

test('host wake coalesces concurrent signals and retains wake during active recovery',async()=>{
 let release,entered
 const started=new Promise(r=>entered=r)
 const gate=new Promise(r=>release=r)
 let calls=0
 const context={}
 const host=createResumeWakeController({context,recover:async(c,{signal})=>{
  assert.equal(c,context);signal.throwIfAborted()
  if(++calls===1){entered();await gate}
  return {calls}
 }})
 const first=host.wake()
 await started
 assert.equal(host.wake(),first)
 assert.equal(host.wake(),first)
 release()
 assert.deepEqual(await first,{calls:2})
 await host.close()
 await assert.rejects(host.wake(),{name:'AbortError'})
})
test('host close cancels active recovery and prevents queued wake',async()=>{
 let entered
 const started=new Promise(r=>entered=r)
 let calls=0
 const host=createResumeWakeController({context:{},recover:async(_c,{signal})=>{
  calls++;entered()
  await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
 }})
 const pending=host.wake()
 const rejected=assert.rejects(pending,{name:'AbortError'})
 await started
 host.wake()
 await host.close()
 await rejected
 assert.equal(calls,1)
})

test('host commits answer before wake; failed wake does not undo answer',async()=>{
 let committed=false,failDiscovery=true,answerCalls=0
 const bp={},business={}
 const gateway={
 answerCollaboration:async(c)=>{assert.equal(c,business);answerCalls++;committed=true;return {authorized:false}},
 discoverPendingResumeDemands:async(c)=>{assert.equal(c,bp);assert.equal(committed,true);if(failDiscovery)throw Error('offline');return ['d']},
 pendingResumeEvents:async()=>[{eventId:'e',sessionId:'s',demandId:'d'}],
 getDemandSession:async()=>({sessionId:'s'}),acknowledgeResume:async()=>{}
 }
 const host=createCollaborationResumeHost({gateway,bpContext:bp,deliver:async e=>({...e,durable:true})})
 assert.deepEqual(await host.answer(business,{}),{answer:{authorized:false},recovery:null,recoveryPending:true})
 failDiscovery=false
 assert.equal((await host.start()).acknowledged,1)
 assert.equal(answerCalls,1)
 await host.close()
})

test('cancelled delivery cannot acknowledge even if receiver reports durable success',async()=>{
 const controller=new AbortController()
 let pending=true
 const event={eventId:'e1',sessionId:'s1',demandId:'d1'}
 const gateway={pendingResumeEvents:async()=>pending?[event]:[],getDemandSession:async()=>({sessionId:'s1'}),acknowledgeResume:async()=>{pending=false}}
 const dispatch=createResumeDispatcher({gateway,deliver:async e=>{controller.abort();return {...e,durable:true}}})
 await assert.rejects(dispatch({},'d1',controller.signal),{name:'AbortError'})
 assert.equal(pending,true)
 assert.deepEqual(await dispatch({},'d1'),{acknowledged:1})
})
