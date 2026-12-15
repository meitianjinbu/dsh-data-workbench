import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewGateway} from '../src/review-gateway.mjs';
import {nativeDocumentHash} from '../src/native-contracts.mjs';
const document={tenantId:'a',demandId:'d1',id:'semantic',revision:1,entities:[],grain:['account'],relationships:[],dimensions:[],metrics:[],invariants:[]};
const request={demandId:'d1',commandId:'s1',idempotencyKey:'s1',expectedRevision:2,kind:'SemanticSpecification',document};
const payload={kind:request.kind,document,contentHash:nativeDocumentHash(document),authorized:false};
function fixture({role='DATA_BP',response=payload}={}){
 const calls=[];
 const gateway=createReviewGateway({authenticate:async()=>({tenantId:'a',actorId:'bp',roles:[role],projectIds:['p1']}),runTransaction:async run=>{
  calls.push('BEGIN');
  try{const result=await run({query:async(sql,params)=>{calls.push({sql,params});return {rows:[{payload:response}]}}});calls.push('COMMIT');return result}catch(e){calls.push('ROLLBACK');throw e}
 }});
 return {gateway,calls};
}
test('PG artifact commands preserve typed document, exact scope and canonical hash',async()=>{
 const {gateway,calls}=fixture();
 assert.deepEqual(await gateway.saveDomainArtifact({}, {...request,tenantId:'forged',authorized:true}),payload);
 assert.deepEqual(await gateway.getDomainArtifact({}, {demandId:'d1',kind:request.kind,id:'semantic',revision:1}),payload);
 const write=calls.find(x=>x.sql?.includes('workbench.save_domain_artifact'));
 assert.deepEqual(write.params,['d1',2,'s1','s1',request.kind,document,nativeDocumentHash(document)]);
 const read=calls.find(x=>x.sql?.includes('workbench.get_domain_artifact'));
 assert.deepEqual(read.params,['d1',request.kind,'semantic',1]);
});
test('PG artifact gateway rejects forged scope, role and corrupted response',async()=>{
 const {gateway,calls}=fixture();
 await assert.rejects(()=>gateway.saveDomainArtifact({}, {...request,document:{...document,tenantId:'b'}}),e=>e.code==='INVALID_DOMAIN_ARTIFACT');
 assert.equal(calls.length,0);
 const denied=fixture({role:'BUSINESS'});
 await assert.rejects(()=>denied.gateway.saveDomainArtifact({},request),e=>e.code==='FORBIDDEN');
 const corrupted=fixture({response:{...payload,contentHash:'wrong'}});
 await assert.rejects(()=>corrupted.gateway.getDomainArtifact({}, {demandId:'d1',kind:request.kind,id:'semantic',revision:1}),e=>e.code==='ARTIFACT_HASH_MISMATCH');
 assert.equal(corrupted.calls.at(-1),'ROLLBACK');
});
