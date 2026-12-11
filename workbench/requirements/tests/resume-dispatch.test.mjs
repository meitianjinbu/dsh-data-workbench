import test from 'node:test'
import assert from 'node:assert/strict'
import {createResumeDispatcher} from '../src/resume-dispatch.mjs'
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
