import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createReviewGateway} from '../src/review-gateway.mjs';
const component=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8')).cases[0].component;
const intent={demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Monthly renewal',consumptionRequirements:[{scenario:'Dashboard'}]}};
const draft={demandId:'d1',expectedRevision:3,commandId:'a1',idempotencyKey:'a1',intentRevision:1,intentHash:'fixture-intent-hash',components:[component]};
function fixture(roles=['DATA_BP']){
 const calls=[];
 const gateway=createReviewGateway({authenticate:async()=>({tenantId:'a',actorId:'bp',roles,projectIds:['p1']}),runTransaction:async run=>{
  calls.push('BEGIN');
  try{const r=await run({query:async(sql,params)=>{calls.push({sql,params});return {rows:[{payload:{authorized:false,status:'DRAFT'}}]};}});calls.push('COMMIT');return r;}
  catch(e){calls.push('ROLLBACK');throw e;}
 }});
 return {gateway,calls};
}
test('PG implementation uses host identity and parameterized intent/draft writes',async()=>{
 const {gateway,calls}=fixture();
 await gateway.saveIntentDraft({}, {...intent,tenantId:'forged',authorized:true});
 await gateway.saveAgreementDraft({}, {...draft,tenantId:'forged',authorized:true});
 const queries=calls.filter(x=>x.sql);
 const write=queries.find(x=>x.sql.includes('workbench.save_agreement_draft'));
 assert.ok(write);
 assert.equal(write.params[0],'d1');
 assert.deepEqual(write.params[4].components,[component]);
 assert.equal(write.params[4].packages[0].kind,'DEVELOPMENT_INPUT');
 assert.equal(write.params[4].packages[0].authorized,false);
 assert.equal(Object.hasOwn(write.params[4],'authorized'),false);
 assert.ok(queries.some(x=>x.sql.includes('workbench.save_intent_draft')));
 assert.ok(queries.every(x=>!x.sql.includes('forged')));
 assert.deepEqual(queries.filter(x=>x.sql.includes('workbench.tenant_id')).map(x=>x.params[0]),['a','a']);
});
test('PG gateway denies wrong role and invalid typed component without write',async()=>{
 const denied=fixture(['BUSINESS']);
 await assert.rejects(()=>denied.gateway.saveAgreementDraft({},draft),e=>e.code==='FORBIDDEN');
 assert.equal(denied.calls.length,0);
 const {gateway,calls}=fixture();
 await assert.rejects(()=>gateway.saveAgreementDraft({}, {...draft,components:[{...component,ownerRef:''}]}),e=>e.code==='INVALID_COMPONENTS');
 assert.ok(!calls.some(x=>x.sql?.includes('workbench.save_agreement_draft')));
});
