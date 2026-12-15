import test from 'node:test'
import assert from 'node:assert/strict'
import {createBoundResumeDelivery} from '../src/resume-dispatch.mjs'
test('restart resumes only an authorized persisted binding, without process-local adoption',async()=>{
 const events=[]
 const gateway={getDemandSession:async(context,{demandId})=>context==='bp'&&demandId==='d'?{demandId:'d',sessionId:'s',projectId:'p'}:null}
 const deliver=createBoundResumeDelivery({gateway,receive:async e=>{events.push(e);return {eventId:e.eventId,sessionId:e.sessionId,durable:true}},authorizePersisted:async({binding})=>binding.projectId==='p'})
 const e={demandId:'d',sessionId:'s',eventId:'e'}
 assert.equal((await deliver(e,{context:'bp'})).durable,true)
 await assert.rejects(()=>deliver({...e,sessionId:'other'},{context:'bp'}),/SESSION_BINDING_CONFLICT/)
 await assert.rejects(()=>deliver(e,{context:'other'}),/SESSION_BINDING_CONFLICT/)
 assert.equal(events.length,1)
})
test('persisted binding does not replace native session authorization',async()=>{
 const gateway={getDemandSession:async()=>({demandId:'d',sessionId:'s',projectId:'p'})}
 const deliver=createBoundResumeDelivery({gateway,receive:async()=>{throw Error('must not deliver')},authorizePersisted:async()=>false})
 await assert.rejects(()=>deliver({demandId:'d',sessionId:'s',eventId:'e'},{context:'bp'}),/SESSION_NOT_OWNED/)
})
