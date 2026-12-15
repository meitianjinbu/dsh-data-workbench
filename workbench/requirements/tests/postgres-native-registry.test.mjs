import test from 'node:test'
import assert from 'node:assert/strict'
import {createReviewGateway} from '../src/review-gateway.mjs'
import {prepareNativeRevision} from '../src/native-contracts.mjs'
const owner={tenantId:'tenant-a',actorId:'owner',roles:['DATA_OWNER'],domainIds:['sales']}
const document={apiVersion:'v1.1.0',kind:'DataProduct',id:'renewal',version:'1.0.0',domain:'sales',description:{purpose:'Renewal review'},team:{name:'sales'},outputPorts:[{id:'monthly',name:'monthly',contractId:'renewal-contract',version:'1.0.0'}]}
const expected=prepareNativeRevision(document,owner.tenantId,'sales')
test('PG native registry uses trusted domain identity and shared canonical validation',async()=>{
 const calls=[]
 let response=expected
 const gateway=createReviewGateway({authenticate:async ctx=>ctx,runTransaction:async fn=>fn({query:async(sql,params)=>{calls.push({sql,params});return {rows:[{payload:response}]}}})})
 assert.deepEqual(await gateway.registerNativeRevision(owner,{domainId:'sales',document,tenantId:'forged',authorized:true}),expected)
 assert.ok(calls.some(x=>x.sql.includes("workbench.domain_ids")&&x.params[0]==='["sales"]'))
 assert.ok(calls.at(-1).sql.includes('workbench.register_native_revision'))
 assert.deepEqual(calls.at(-1).params,['sales',document,expected.ref.contentHash])
 assert.deepEqual(await gateway.getNativeRevision(owner,{ref:expected.ref}),expected)
 const count=calls.length
 await assert.rejects(()=>gateway.registerNativeRevision({...owner,domainIds:[]},{domainId:'sales',document}),e=>e.code==='FORBIDDEN')
 await assert.rejects(()=>gateway.registerNativeRevision({...owner,roles:['DATA_BP']},{domainId:'sales',document}),e=>e.code==='FORBIDDEN')
 assert.equal(calls.length,count)
 response={...expected,ref:{...expected.ref,contentHash:'0'.repeat(64)}}
 await assert.rejects(()=>gateway.getNativeRevision(owner,{ref:expected.ref}),e=>e.code==='NATIVE_HASH_MISMATCH')
})

test('PG prepares release from exact registered ports using shared dataset profile, not request assertions',async()=>{
 const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'renewal-contract',version:'1.0.0',domain:'sales',description:{purpose:'Monthly renewal review'},schema:[{name:'renewal',dataGranularityDescription:'One account per month',properties:[{name:'account_id',logicalType:'string'}],quality:[{type:'sql',query:'SELECT COUNT(*) FROM duplicates',mustBe:0}]}],slaProperties:[{property:'freshness',value:15,unit:'min'}],servers:[{server:'fixture',type:'custom'}]}
 const contractRecord=prepareNativeRevision(contract,owner.tenantId,'sales')
 let raw={product:expected,contracts:[contractRecord],releases:[]}
 const gateway=createReviewGateway({authenticate:async ctx=>ctx,runTransaction:async fn=>fn({query:async()=>({rows:[{payload:raw}]})})})
 const result=await gateway.prepareNativeRelease(owner,{productRef:expected.ref,eligible:true,authorized:true})
 assert.equal(result.eligible,true)
 assert.equal(result.authorized,false)
 assert.deepEqual(result.subject.ports.outputPorts[0].contractRef,contractRecord.ref)
 assert.deepEqual(result.subject.upstreamReleases,[])
 raw={...raw,contracts:[]}
 await assert.rejects(()=>gateway.prepareNativeRelease(owner,{productRef:expected.ref}),e=>e.code==='NATIVE_PORT_REFERENCE_UNRESOLVED')
 raw={...raw,contracts:[{...contractRecord,document:{...contract,version:'2.0.0'}}]}
 await assert.rejects(()=>gateway.prepareNativeRelease(owner,{productRef:expected.ref}))
})
