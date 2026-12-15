import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createReviewGateway} from '../src/review-gateway.mjs';
const component=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8')).cases[0].component;
const ref=(kind,id)=>({kind,id,revision:1});
const consumption={id:component.consumptionRefs[0],usageCaseRef:'monthly',consumer:'Sales',businessAction:'Review accounts',expectedOutcome:'One row per active account per month',preferredForms:['TABLE'],lifecycle:'CONTINUOUS',serviceExpectations:[],sourceRefs:[]};
const obligation={id:component.obligationIds[0],subjectRef:ref('DeliveryComponent',component.id),assertion:'Unique account per month',methodRef:'fixture:unique',expected:true,requiredBefore:'ACCEPTANCE',critical:true,ownerRole:'DATA_BP'};
const formalAgreement={id:'agreement',tenantId:'a',demandId:'d1',revision:1,intentRef:ref('BusinessIntent','intent'),semanticRef:ref('SemanticSpecification','semantic'),assessmentRef:ref('CapabilityAssessment','assessment'),proposalRef:ref('SolutionProposal','proposal'),obligations:[obligation],decisionRefs:[],status:'CANDIDATE',components:[component],consumptionRequirements:[consumption],endToEndObligationIds:[obligation.id]};
const request={demandId:'d1',commandId:'a1',idempotencyKey:'a1',expectedRevision:5,intentRevision:1,intentHash:'intent-hash',components:[component],formalAgreement};
function fixture(){
 const calls=[];
 const gateway=createReviewGateway({authenticate:async()=>({tenantId:'a',actorId:'bp',roles:['DATA_BP'],projectIds:['p1']}),runTransaction:async run=>run({query:async(sql,params)=>{
  calls.push({sql,params});return {rows:[{payload:{authorized:false,revision:1,formalAgreement}}]};
 }})});
 return {gateway,calls};
}
test('PG formal agreement preserves full V1.1 candidate document',async()=>{
 const {gateway,calls}=fixture();
 await gateway.saveAgreementDraft({},request);
 const write=calls.find(x=>x.sql.includes('workbench.save_agreement_draft'));
 assert.deepEqual(write.params[4].formalAgreement,formalAgreement);
 assert.equal(write.params[4].packages[0].authorized,false);
});
test('PG formal agreement rejects wrong scope, stale intent and pre-authorized document',async()=>{
 const {gateway,calls}=fixture();
 await assert.rejects(()=>gateway.saveAgreementDraft({}, {...request,formalAgreement:{...formalAgreement,tenantId:'b'}}),e=>e.code==='INVALID_FORMAL_AGREEMENT');
 await assert.rejects(()=>gateway.saveAgreementDraft({}, {...request,formalAgreement:{...formalAgreement,status:'BASELINED'}}),e=>e.code==='INVALID_FORMAL_AGREEMENT');
 await assert.rejects(()=>gateway.saveAgreementDraft({}, {...request,intentRevision:2}),e=>e.code==='STALE_INTENT');
 assert.equal(calls.length,0);
});
