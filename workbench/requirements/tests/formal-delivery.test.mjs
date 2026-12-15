import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateFormalAgreement,deriveDevelopmentInput} from '../src/formal-delivery.mjs';
import {validateV11Instance} from '../src/standard-validation.mjs';
const {cases}=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8'));
const component=structuredClone(cases[0].component);
const ref=(kind,id)=>({kind,id,revision:1});
const intentRef=ref('BusinessIntent','intent'),semanticRef=ref('SemanticSpecification','semantic'),assessmentRef=ref('CapabilityAssessment','assessment'),proposalRef=ref('SolutionProposal','proposal');
const obligation={id:component.obligationIds[0],subjectRef:ref('DeliveryComponent',component.id),assertion:'unique account per month',methodRef:'fixture:unique',expected:true,requiredBefore:'ACCEPTANCE',critical:true,ownerRole:'DATA_BP'};
const consumption={id:component.consumptionRefs[0],usageCaseRef:'monthly',consumer:'Sales',businessAction:'review accounts',expectedOutcome:'one row per active account per month',preferredForms:['TABLE'],lifecycle:'CONTINUOUS',serviceExpectations:[],sourceRefs:[ref('SourceMaterial','intake')]};
const candidate={id:'agreement',tenantId:'a',revision:1,demandId:'d1',intentRef,semanticRef,assessmentRef,proposalRef,obligations:[obligation],decisionRefs:[ref('Decision','decision')],status:'CANDIDATE',components:[component],consumptionRequirements:[consumption],endToEndObligationIds:[obligation.id]};
const scope={tenantId:'a',demandId:'d1',revision:1,components:[component]};
test('G09 complete original agreement is validated without changing candidate',()=>{
 assert.deepEqual(validateFormalAgreement(candidate,scope),candidate);
 for(const bad of [{...candidate,tenantId:'b'},{...candidate,status:'BASELINED'},{...candidate,obligations:[]},{...candidate,consumptionRequirements:[]},{...candidate,endToEndObligationIds:['unknown']},{...candidate,components:[{...component,ownerRef:'other'}]}])assert.throws(()=>validateFormalAgreement(bad,scope));
});
test('T13 T18 full development input derives only from confirmed agreement and resolved context',()=>{
 const agreement={...candidate,status:'BASELINED'};
 const context={bindings:[],deferredIssueIds:[],evidenceRefs:[ref('Evidence','e1')],handoffId:'handoff-1'};
 const result=deriveDevelopmentInput(agreement,component.id,context);
 assert.equal(validateV11Instance('DevelopmentInputPackage',result).valid,true);
 assert.deepEqual(result.agreementRef,ref('Agreement','agreement'));
 assert.deepEqual(result.obligations,[obligation]);
 assert.deepEqual(result.specification,component.specification);
 assert.deepEqual(result.decisionRefs,candidate.decisionRefs);
 assert.deepEqual(result.evidenceRefs,context.evidenceRefs);
 assert.equal(result.target,'DATA');
 assert.throws(()=>deriveDevelopmentInput(candidate,component.id,context));
 assert.throws(()=>deriveDevelopmentInput(agreement,component.id,{...context,evidenceRefs:undefined}));
 const reused={...component,action:'REUSE',workScope:'NONE'};
 assert.equal(deriveDevelopmentInput({...agreement,components:[reused]},component.id,context),null);
});

test('G09 SQLite formal candidate binds confirmation and persists full handoff input',async()=>{
 const {createSqliteDemandStore}=await import('../src/sqlite-commands.mjs');
 const store=createSqliteDemandStore(':memory:');
 const business={tenantId:'a',actorId:'requester',roles:['BUSINESS'],projectIds:['p1']};
 const bp={tenantId:'a',actorId:'bp',roles:['DATA_BP'],projectIds:['p1']};
 try{
  store.submit(business,{demandId:'d1',commandId:'s',idempotencyKey:'s',payload:{title:'Account review',projectId:'p1',intake:{message:'Monthly account review',sourceRefs:[],attachments:[]}}});
  store.advance(bp,{demandId:'d1',commandId:'claim',idempotencyKey:'claim',expectedRevision:1,payload:{next:'ANALYZING'}});
  const intent=store.saveIntentDraft(bp,{demandId:'d1',commandId:'i',idempotencyKey:'i',expectedRevision:2,intent:{goal:'Monthly account review',consumptionRequirements:[{scenario:'Sales review'}]}});
  const request={demandId:'d1',commandId:'a',idempotencyKey:'a',expectedRevision:3,intentRevision:1,intentHash:intent.contentHash,components:[component],formalAgreement:candidate};
  assert.throws(()=>store.saveAgreementDraft(bp,{...request,formalAgreement:{...candidate,tenantId:'other'}}),e=>e.code==='INVALID_FORMAL_AGREEMENT');
  const draft=store.saveAgreementDraft(bp,request);
  assert.deepEqual(draft.formalAgreement,candidate);
  store.advance(bp,{demandId:'d1',commandId:'review',idempotencyKey:'review',expectedRevision:4,payload:{next:'READY_FOR_REVIEW'}});
  const review=store.prepareAgreementBaseline(bp,'d1',1);
  const command={demandId:'d1',commandId:'baseline',idempotencyKey:'baseline',expectedRevision:5,draftRevision:1,subjectHash:review.subjectHash};
  const permit=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,authorizationId:'fixture-baseline'});
  assert.ok(review.blockers.includes('ARTIFACT_REFERENCES_UNRESOLVED'));
  assert.throws(()=>store.baselineAgreement(bp,command,x=>({...permit(x),referencesResolved:true})),e=>e.code==='AGREEMENT_GATE_REQUIRED');
  assert.equal(store.get(bp,'d1').revision,5);
  const common={tenantId:'a',demandId:'d1',revision:1};
  const attributed=value=>({value,origin:'USER_STATED',sourceRefs:[]});
  const documents=[
    ['BusinessIntent',{...common,id:'intent',goal:attributed('Monthly account review'),problem:attributed('Reporting gap'),value:attributed('Reliable reporting'),usageCases:[{id:'monthly',consumer:'Sales',scenario:'Monthly review',action:'review accounts',expectedOutcome:consumption.expectedOutcome}],rules:[],constraints:[],serviceExpectations:[],consumptionRequirements:[consumption]}],
    ['SemanticSpecification',{...common,id:'semantic',entities:[],grain:['account','month'],relationships:[],dimensions:[],metrics:[],invariants:[]}],
    ['CapabilityAssessment',{...common,id:'assessment',required:[],candidates:[],bindings:[],gaps:[],claimRefs:[],evidenceRefs:[],route:'R0',capabilityGaps:[]}],
    ['SolutionProposal',{...common,id:'proposal',route:'R0',intentRef,semanticRef,assessmentRef,scope:[],exclusions:[],dependencies:[],risks:[],issueIds:[],evidenceRefs:[],status:'CANDIDATE',components:[component]}]
  ];
  let revision=5;
  for(const [kind,document] of documents){
    const key='artifact-'+kind;
    store.saveDomainArtifact(bp,{demandId:'d1',commandId:key,idempotencyKey:key,expectedRevision:revision++,kind,document});
  }
  const confirmed=store.prepareAgreementBaseline(bp,'d1',1);
  assert.equal(confirmed.subject.resolvedArtifacts.length,4);
  assert.ok(!confirmed.blockers.includes('ARTIFACT_REFERENCES_UNRESOLVED'));
  assert.notEqual(confirmed.subjectHash,review.subjectHash);
  assert.ok(confirmed.blockers.includes('SUPPORTING_REFERENCES_UNRESOLVED'));
  assert.throws(()=>store.baselineAgreement(bp,{...command,expectedRevision:revision,subjectHash:confirmed.subjectHash},x=>({...permit(x),referencesResolved:true})),e=>e.code==='AGREEMENT_GATE_REQUIRED');
  // No professional review was actually recorded in this fixture. Do not invent one.
  const corrected={...candidate,revision:2,decisionRefs:[]};
  store.saveAgreementDraft(bp,{...request,expectedRevision:revision++,commandId:'a2',idempotencyKey:'a2',formalAgreement:corrected});
  const resolved=store.prepareAgreementBaseline(bp,'d1',2);
  assert.deepEqual(resolved.subject.resolvedSupportingReferences,[]);
  assert.ok(!resolved.blockers.includes('SUPPORTING_REFERENCES_UNRESOLVED'));
  const finalCommand={...command,draftRevision:2,expectedRevision:revision,subjectHash:resolved.subjectHash};
  assert.throws(()=>store.baselineAgreement(bp,{...finalCommand,subjectHash:review.subjectHash},permit),e=>e.code==='STALE_CONFIRMATION');
  assert.throws(()=>store.baselineAgreement(bp,finalCommand,permit),e=>e.code==='FORBIDDEN');
  const baseline=store.baselineAgreement(bp,finalCommand,x=>({...permit(x),referencesResolved:true}));
  assert.deepEqual(baseline.resolvedArtifacts,resolved.subject.resolvedArtifacts);
  assert.deepEqual(baseline.resolvedSupportingReferences,[]);
  assert.deepEqual(baseline.formalAgreement,{...corrected,status:'BASELINED'});
  const handoff={demandId:'d1',commandId:'handoff',idempotencyKey:'handoff',expectedRevision:revision+1,agreementHash:baseline.contentHash,componentId:component.id};
  const authorize=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'fixture-handoff',ownerRole:'DATA_OWNER'});
  assert.throws(()=>store.handoffComponent(bp,handoff,authorize),e=>e.code==='INVALID_DEVELOPMENT_CONTEXT');
  assert.throws(()=>store.handoffComponent(bp,handoff,x=>({...authorize(x),developmentContext:{bindings:[],deferredIssueIds:[],evidenceRefs:[ref('Evidence','e1')]}})),e=>e.code==='INVALID_DEVELOPMENT_CONTEXT');
  const result=store.handoffComponent(bp,handoff,x=>({...authorize(x),developmentContext:{bindings:[],deferredIssueIds:[],evidenceRefs:[]}}));
  assert.equal(validateV11Instance('DevelopmentInputPackage',result.developmentInput).valid,true);
  assert.deepEqual(store.listComponentHandoffs(bp,'d1'),[result]);
  assert.deepEqual(store.getAgreementBaseline(bp,'d1'),baseline);
 }finally{store.close()}
});
