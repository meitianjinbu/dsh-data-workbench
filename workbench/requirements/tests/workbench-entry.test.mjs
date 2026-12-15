import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorkbenchEntry} from '../src/workbench-entry.mjs'
test('business entry exposes only scoped work and natural language intake',async()=>{
 const calls=[]
 const ops={listDemandTasks:async r=>({items:[{demandId:'d',title:'Inventory',revision:1,action:'OPEN'}],nextCursor:null}),listCollaborationTasks:async()=>({items:[{requestId:'q',demandId:'d',question:'Which warehouse?',subjectRevision:1,subjectHash:'hash'}],nextCursor:null}),submit:async r=>{calls.push(r);return {demandId:'d'}},answerCollaboration:async r=>r}
 const entry=createWorkbenchEntry({role:'BUSINESS',operations:ops})
 const home=await entry.home()
 assert.deepEqual(home.sections.map(s=>s.id),['questions','demands'])
 assert.equal(home.sections[0].items[0].operation,'answerCollaboration')
 assert.equal((await entry.perform('submit',{message:'Inventory'})).demandId,'d')
 assert.deepEqual(calls,[{message:'Inventory'}])
 await assert.rejects(()=>entry.perform('baselineAgreement',{}),e=>e.code==='FORBIDDEN')
})
test('BP delivery confirmation requires preview and explicit confirmation',async()=>{
 let executed=0
 const ops={getDeliveryWork:async()=>({nextAction:'HANDOFF',expectedRevision:6,agreementHash:'a',components:[{componentId:'c',action:'HANDOFF'}]}),prepareHandoffComponent:async r=>({subject:{aggregateRevision:6,demandId:r.demandId},subjectHash:'b'.repeat(64),authorized:false}),handoffComponent:async r=>{executed++;return r}}
 const entry=createWorkbenchEntry({role:'DATA_BP',operations:ops})
 const detail=await entry.delivery({demandId:'d'})
 const action=detail.actions[0]
 assert.equal(action.prepare,'prepareHandoffComponent')
 await assert.rejects(()=>entry.perform(action.operation,action.request),e=>e.code==='HUMAN_CONFIRMATION_REQUIRED')
 const preview=await entry.perform(action.prepare,action.request)
 const result=await entry.perform(action.operation,{...action.request,subjectHash:preview.subjectHash,humanConfirmed:true})
 assert.equal(result.subjectHash,preview.subjectHash)
 assert.equal(executed,1)
})
test('owner proposal inbox exposes actual approval operation, not BP actions',async()=>{
 const entry=createWorkbenchEntry({role:'DATA_OWNER',operations:{listNativeProposalTasks:async()=>({items:[{proposalId:'p',demandId:'d'}],nextCursor:null})}})
 const home=await entry.home()
 assert.equal(home.sections[0].items[0].operation,'approveNativeProposal')
 await assert.rejects(()=>entry.perform('submit',{message:'x'}),e=>e.code==='FORBIDDEN')
})
