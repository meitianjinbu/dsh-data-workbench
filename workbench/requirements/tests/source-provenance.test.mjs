import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readIntakeFragment} from '../src/source-provenance.mjs'
const bytes=Buffer.from('销售按CRM客户统计。\n财务金额包含关联冲销。')
const ref={id:'chat-1',version:'1',locator:'fixture:chat',kind:'CHAT',contentHash:createHash('sha256').update(bytes).digest('hex')}
const principal={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
const intake={message:'续约分析',sourceRefs:[],attachments:[ref]}
const request={sourceId:ref.id,version:'1',start:0,end:11}
const load=async({principal,demandId,ref})=>({access:'ALLOW',tenantId:principal.tenantId,demandId,sourceId:ref.id,version:ref.version,locator:ref.locator,mediaType:'text/plain',bytes})
const read=(patch={})=>readIntakeFragment({principal,demandId:'d',intake,request,load,...patch})
test('reads exact UTF-16 range from immutable authorized chat, not model-supplied quote',async()=>{
 const result=await read()
 assert.equal(result.text,bytes.toString('utf8').slice(0,11))
 assert.equal(result.contentHash,ref.contentHash)
 assert.equal(result.locator,'utf16:0:11')
 assert.equal(result.assurance,'RETRIEVED_NOT_VERIFIED')
 assert.equal(result.authorized,false)
})
test('rejects unknown references, unpinned bytes, ACL denial, tampering, wrong scope and invalid offsets',async()=>{
 for(const patch of [
  {request:{...request,sourceId:'foreign'}},
  {intake:{...intake,attachments:[{...ref,contentHash:undefined}]}},
  {load:async x=>({...await load(x),access:'DENY'})},
  {load:async x=>({...await load(x),bytes:Buffer.from('forged')})},
  {load:async x=>({...await load(x),demandId:'other'})},
  {request:{...request,end:999}},
 ])await assert.rejects(()=>read(patch))
 const ctrl=new AbortController();ctrl.abort()
 await assert.rejects(()=>read({signal:ctrl.signal,load:async()=>{throw Error('must not run')}}),e=>e.name==='AbortError')
})
