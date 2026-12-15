import test from 'node:test'
import assert from 'node:assert/strict'
import {createSqliteReviewGateway} from '../src/sqlite-gateway.mjs'
import {createHostOperations} from '../src/host-operations.mjs'
const business={tenantId:'t',actorId:'b',roles:['BUSINESS'],projectIds:['p']}
const bp={...business,actorId:'bp',roles:['DATA_BP']}
test('original local chat survives restart and exact source verification without synthetic loader',async()=>{
 const {mkdtemp,rm}=await import('node:fs/promises')
 const {join}=await import('node:path')
 const {tmpdir}=await import('node:os')
 const dir=await mkdtemp(join(tmpdir(),'local-source-'))
 let g
 try{
  const path=join(dir,'db.sqlite')
  g=createSqliteReviewGateway({path,authenticate:x=>x})
  const host=createHostOperations({gateway:g,context:business,role:'BUSINESS',projectId:'p'})
  await host.submit({message:'Monthly review',requestId:'d',materials:[{id:'chat',kind:'CHAT',text:'CRM 客户口径。'}]})
  g.close();g=createSqliteReviewGateway({path,authenticate:x=>x})
  await g.advanceDemand(bp,{demandId:'d',next:'ANALYZING',expectedRevision:1,commandId:'claim',idempotencyKey:'claim'})
  const intake=await g.getInitialIntake(bp,{demandId:'d'})
  assert.equal(intake.attachments[0].id,'chat')
  assert.equal(intake.attachments[0].utf16Length,9)
  assert.equal(intake.localMaterials,undefined)
  const result=await g.readDemandSourceFragment(bp,{demandId:'d',sourceId:'chat',version:'1',start:0,end:9})
  assert.equal(result.text,'CRM 客户口径。')
  assert.equal(result.assurance,'RETRIEVED_NOT_VERIFIED')
  assert.equal(result.contentHash,intake.attachments[0].contentHash)
  await assert.rejects(()=>g.readDemandSourceFragment({...bp,actorId:'other'},{demandId:'d',sourceId:'chat',version:'1',start:0,end:9}),e=>e.code==='FORBIDDEN')
  await assert.rejects(()=>createHostOperations({gateway:g,context:business,role:'BUSINESS',projectId:'p'}).submit({message:'x',materials:[{id:'x',kind:'SCREENSHOT',text:'fabricated OCR'}]}),e=>e.code==='INVALID_INPUT')
 }finally{g?.close();await rm(dir,{recursive:true,force:true})}
})
