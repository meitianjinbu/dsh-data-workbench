import test from 'node:test'
import assert from 'node:assert/strict'
import {createHostOperations} from '../src/host-operations.mjs'

test('host operations bind private identity and project, never accept caller principal',async()=>{
 const capability=Object.freeze({})
 const calls=[]
 const gateway={submitDemand:async(...args)=>{calls.push(args);return {demand:{id:'d'}}}}
 const host=createHostOperations({gateway,context:capability,role:'BUSINESS',projectId:'p'})
 const result=await host.submit({message:'Monthly renewal count',requestId:'r'})
 assert.deepEqual(result,{demand:{id:'d'}})
 assert.equal(calls[0][0],capability)
 assert.deepEqual(calls[0][1],{demandId:'r',title:'Monthly renewal count',projectId:'p',commandId:'r',idempotencyKey:'r',intake:{message:'Monthly renewal count',sourceRefs:[],attachments:[]}})
 await assert.rejects(()=>host.submit({message:'x',requestId:'r2',projectId:'other'}),e=>e.code==='INVALID_INPUT')
 assert.equal(calls.length,1)
 assert.equal(host.approveNativeProposal,undefined)
 assert.equal(host.baselineAgreement,undefined)
})

test('BP host can inspect and request explicit decisions, but cannot approve as owner',async()=>{
 const capability={}
 const calls=[]
 const gateway=Object.fromEntries(['loadDemandState','prepareAgreementBaseline','baselineAgreement','reviewNativeProposal','approveNativeProposal','handoffComponent','recordConsumptionVerification','invalidateComponents','rehandoffComponent','fulfillDemand'].map(name=>[name,async(context,request)=>{calls.push({name,context,request});return name}]))
 const host=createHostOperations({gateway,context:capability,role:'DATA_BP',projectId:'p'})
 for(const name of ['loadDemandState','prepareAgreementBaseline','baselineAgreement','reviewNativeProposal','handoffComponent','recordConsumptionVerification','invalidateComponents','rehandoffComponent','fulfillDemand']){
  assert.equal(await host[name]({demandId:'d'}),name)
  assert.equal(calls.at(-1).context,capability)
 }
 assert.equal(host.approveNativeProposal,undefined)
 assert.equal(host.submit,undefined)
 assert.equal(host.publishNativeRelease,undefined)
})

test('owner host exposes registration decision only through existing gateway and has no BP operations',async()=>{
 const context={}
 const gateway={getNativeProposal:async()=>({approval:null}),approveNativeProposal:async(c,r)=>{assert.equal(c,context);return r}}
 const host=createHostOperations({gateway,context,role:'DATA_OWNER',projectId:'p'})
 const request={demandId:'d',proposalId:'p1',subjectHash:'h',reviewHash:'r',expectedRevision:5,commandId:'a',idempotencyKey:'a'}
 assert.deepEqual(await host.approveNativeProposal(request),request)
 assert.equal(host.reviewNativeProposal,undefined)
 assert.equal(host.baselineAgreement,undefined)
 assert.equal(host.registerNativeRevision,undefined)
 assert.equal(host.publishNativeRelease,undefined)
 assert.throws(()=>createHostOperations({gateway,context,role:'ADMIN',projectId:'p'}),e=>e.code==='INVALID_INPUT')
})
