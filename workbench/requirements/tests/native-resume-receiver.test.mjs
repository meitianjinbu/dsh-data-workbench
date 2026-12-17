import test from 'node:test'
import assert from 'node:assert/strict'
import {createNativeResumeReceiver} from '../src/native-resume-receiver.mjs'
test('native receiver retries flush without duplicate pending input and resumes exact session',async()=>{
 const queue=[],events=[]
 let agent,flushes=0,retained=0
 const receiver=createNativeResumeReceiver({
 agents:{get:()=>agent,resume:async options=>{
  assert.equal(options.resumeSessionId,'s1')
  agent={id:'s1',session:{id:'s1',snapshotEvents:()=>events},inbox:{nextTurn:queue,nextStep:[]},whenIdle:async()=>{},followup:m=>queue.push(m)}
  return {agent}
 }},
 sessions:{flush:async()=>++flushes>1},
 resumeOptions:async()=>({resumeSessionId:'wrong'}),retainHandle:()=>retained++
 })
 const event={eventId:'e1',sessionId:'s1',demandId:'d1'}
 await assert.rejects(receiver(event),/SESSION_DURABILITY_UNAVAILABLE/)
 assert.equal(queue.length,1)
 assert.equal((await receiver(event)).durable,true)
 assert.equal(queue.length,1)
 events.push({type:'user/message',data:queue.pop()})
 await receiver(event)
 assert.equal(queue.length,0)
 assert.equal(retained,1)
})

test('claimed message is admitted at idle boundary before durable confirmation',async()=>{
 const events=[],queue=[]
 let claim,deliveries=0
 const agent={id:'s1',session:{id:'s1',snapshotEvents:()=>events},inbox:{nextTurn:queue,nextStep:[]},
 followup:m=>{deliveries++;claim=m},
 whenIdle:async()=>{if(claim){events.push({type:'user/message',data:claim});claim=undefined}}}
 const receive=createNativeResumeReceiver({agents:{get:()=>agent},sessions:{flush:async()=>true},resumeOptions:async()=>({}),retainHandle:()=>{}})
 const event={eventId:'e1',sessionId:'s1',demandId:'d1'}
 assert.equal((await receive(event)).durable,true)
 await receive(event)
 assert.equal(deliveries,1)
})

test('revocation during native delivery leaves the durable event retryable without duplicate input',async()=>{
 const events=[]
 const controller=new AbortController()
 let delivered=0,flushes=0
 const agent={id:'s1',session:{id:'s1',snapshotEvents:()=>events},inbox:{nextTurn:[],nextStep:[]},
  whenIdle:async()=>{},followup:m=>{delivered++;events.push({type:'user/message',data:m})}}
 const receiver=createNativeResumeReceiver({agents:{get:()=>agent},sessions:{flush:async()=>{if(++flushes===1)controller.abort();return true}},resumeOptions:async()=>({}),retainHandle:()=>{}})
 const event={eventId:'e1',sessionId:'s1',demandId:'d1'}
 await assert.rejects(receiver(event,{signal:controller.signal}),{name:'AbortError'})
 assert.equal(delivered,1)
 assert.equal((await receiver(event)).durable,true)
 assert.equal(delivered,1)
})

test('explicit live Agent scope can never be silently replaced by same-session instance',async()=>{
 const event={eventId:'e1',sessionId:'s1',demandId:'d1'}
 let current,deliveries=0
 const replacement={id:'s1',session:{id:'s1'}}
 const original={id:'s1',session:{id:'s1',snapshotEvents:()=>[]},inbox:{nextTurn:[],nextStep:[]},
  whenIdle:async()=>{current=replacement},followup:()=>{deliveries++}}
 current=original
 const receiver=createNativeResumeReceiver({agents:{get:()=>current},sessions:{flush:async()=>true},resumeOptions:async()=>{throw Error('unexpected restoration')},retainHandle:()=>{}})
 await assert.rejects(receiver(event,{expectedAgent:original}),/AGENT_BINDING_CONFLICT/)
 await assert.rejects(receiver(event,{expectedAgent:original}),/AGENT_BINDING_CONFLICT/)
 assert.equal(deliveries,0)
})
