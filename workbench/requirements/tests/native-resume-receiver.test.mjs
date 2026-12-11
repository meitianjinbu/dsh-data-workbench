import test from 'node:test'
import assert from 'node:assert/strict'
import {createNativeResumeReceiver} from '../src/native-resume-receiver.mjs'
test('native receiver retries flush without duplicate pending input and resumes exact session',async()=>{
 const queue=[],events=[]
 let agent,flushes=0,retained=0
 const receiver=createNativeResumeReceiver({
 agents:{get:()=>agent,resume:async options=>{
  assert.equal(options.resumeSessionId,'s1')
  agent={id:'s1',session:{id:'s1',snapshotEvents:()=>events},inbox:{nextTurn:queue,nextStep:[]},followup:m=>queue.push(m)}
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
