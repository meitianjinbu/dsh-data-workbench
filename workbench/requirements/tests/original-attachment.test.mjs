import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createSqliteReviewGateway} from '../src/sqlite-gateway.mjs'
import {createHostOperations} from '../src/host-operations.mjs'
const sha=x=>createHash('sha256').update(x).digest('hex')
const bytes=Buffer.from('%PDF-1.7\noriginal document')
const business={tenantId:'t',actorId:'b',roles:['BUSINESS'],projectIds:['p']}
const bp={...business,actorId:'bp',roles:['DATA_BP']}
test('verbatim original admission, scoped page extraction and independently verified quote',async()=>{
 const saved=new Map()
 const attachments={async saveFile({data,name}){const id=sha(data);saved.set(id,Buffer.from(data));return {attachmentId:id,name,bytes:data.length}},async *readFileStream(ref){yield saved.get(ref.attachmentId)}}
 const extractOriginal=async({locator,bytes})=>({locator,text:'Original page text',contentHash:sha(bytes),method:'fixture-parser'})
 const verifyOriginal=async({locator,bytes,quote})=>({locator,contentHash:sha(bytes),independent:true,method:'fixture-independent-parser',outcome:quote==='Original page text'?'PASS':'FAIL'})
 const g=createSqliteReviewGateway({path:':memory:',authenticate:x=>x,attachments,extractOriginal,verifyOriginal})
 try{
 const host=createHostOperations({gateway:g,context:business,role:'BUSINESS',projectId:'p'})
 await host.submit({message:'Read contract',requestId:'d',originals:[{id:'doc',name:'contract.pdf',mediaType:'application/pdf',data:bytes.toString('base64')}]})
 await g.advanceDemand(bp,{demandId:'d',next:'ANALYZING',expectedRevision:1,commandId:'c',idempotencyKey:'c'})
 const request={demandId:'d',sourceId:'doc',version:'1',locator:'page:1'}
 const result=await g.readDemandOriginal(bp,request)
 assert.equal(result.contentHash,sha(bytes));assert.equal(result.assurance,'RETRIEVED_NOT_VERIFIED')
 await assert.rejects(()=>g.readDemandOriginal({...bp,actorId:'other'},request),e=>e.code==='FORBIDDEN')
 const i=await g.saveIntentDraft(bp,{demandId:'d',expectedRevision:2,commandId:'i',idempotencyKey:'i',intent:{goal:'Contract review',consumptionRequirements:[{scenario:'Review'}]}})
 await g.reportIssueDraft(bp,{demandId:'d',expectedRevision:3,commandId:'q',idempotencyKey:'q',issueId:'q',question:'Contract wording?',intentRevision:1,intentHash:i.contentHash})
 const candidate={sourceId:'doc',revision:1,locator:'page:1',assurance:'RETRIEVED_NOT_VERIFIED',rule:JSON.stringify({type:'INTAKE_ORIGINAL_QUOTE',version:'1',contentHash:sha(bytes),quote:result.text})}
 const e=await g.verifyIssueEvidence(bp,{demandId:'d',issueId:'q',evidenceId:'e',expectedRevision:4,commandId:'e',idempotencyKey:'e',candidate})
 assert.equal(e.outcome,'PASS')
 saved.set(sha(bytes),Buffer.from('tampered'))
 await assert.rejects(()=>g.readDemandOriginal(bp,request),e=>e.code==='SOURCE_HASH_MISMATCH')
 }finally{g.close()}
})
