import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSqliteReviewGateway} from '../src/sqlite-gateway.mjs';
import {createSqliteDemandStore} from '../src/sqlite-commands.mjs';
const owner={tenantId:'a',actorId:'owner',roles:['DATA_OWNER'],domainIds:['sales']};
const bp={tenantId:'a',actorId:'bp',roles:['DATA_BP'],projectIds:['p1','p2']};
const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'renewal',version:'1.0.0',domain:'sales',description:{purpose:'Monthly account review'},schema:[{name:'renewal',dataGranularityDescription:'One account per month',properties:[{name:'account_id',logicalType:'string'}],quality:[{type:'sql',query:'SELECT COUNT(*) FROM duplicates',mustBe:0}]}],slaProperties:[{property:'freshness',value:15,unit:'min'}],servers:[{server:'fixture',type:'custom'}]};
const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'sales-renewal',version:'1.0.0',domain:'sales',description:{purpose:'Monthly renewal review'},team:{name:'sales-data'},outputPorts:[{id:'monthly',name:'monthly',contractId:'renewal',version:'1.0.0'}]};
import {recordFixtureQuality,fixtureQualityPolicy} from '../src/fixture-quality-execution.mjs';
async function setup(s){
 s.registerNativeRevision(owner,{domainId:'sales',document:contract});
 const ref=s.registerNativeRevision(owner,{domainId:'sales',document:product}).ref;
 const prepared=s.prepareNativeRelease(owner,{productRef:ref});
 await recordFixtureQuality(s,owner,{productRef:ref});
 const release=s.publishNativeRelease(owner,{productRef:ref,subjectHash:prepared.subjectHash},({principal,subjectHash,qualityEvidence})=>({qualityEvidenceHash:qualityEvidence.batchHash,actorId:principal.actorId,subjectHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'approval',verification:{subjectHash,independent:true,status:'PASS',evidenceRef:'fixture:verification',portIds:['monthly']}}),fixtureQualityPolicy);
 s.registerNativeRevision(owner,{domainId:'sales',document:{...product,version:'2.0.0'}});
 return release;
}
const allow=({principal,projectId,productRef,portId})=>({decision:'ALLOW',tenantId:principal.tenantId,actorId:principal.actorId,projectId,productRef,portId});
test('N01 only released products are discoverable, two projects resolve same immutable reference',async()=>{
 const s=createSqliteDemandStore(':memory:');
 try{
  const release=await setup(s);
  const a=s.discoverNativeProducts(bp,{projectId:'p1',query:'renewal'},allow);
  const b=s.discoverNativeProducts(bp,{projectId:'p2',query:'renewal'},allow);
  assert.equal(a.length,1);assert.deepEqual(a,b);
  assert.deepEqual(a[0].productRef,release.productRef);
  assert.equal(a[0].authorized,false);
  const req={projectId:'p1',productRef:release.productRef,portId:'monthly',releaseHash:release.subjectHash};
  const resolved=s.resolvePublishedPort(bp,req,allow);
  assert.deepEqual(resolved.contract,contract);
  assert.equal(resolved.dataAccessGranted,false);
  assert.equal(resolved.authorized,false);
  assert.deepEqual(s.resolvePublishedPort(bp,{...req,projectId:'p2'},allow).contractRef,resolved.contractRef);
  assert.throws(()=>s.resolvePublishedPort(bp,{...req,releaseHash:'wrong'},allow),e=>e.code==='STALE_CONFIRMATION');
  assert.throws(()=>s.resolvePublishedPort(bp,req),e=>e.code==='CAPABILITY_UNAVAILABLE');
  assert.throws(()=>s.resolvePublishedPort(bp,req,x=>({...allow(x),projectId:'other'})),e=>e.code==='FORBIDDEN');
  assert.throws(()=>s.resolvePublishedPort({...bp,projectIds:[]},req,allow),e=>e.code==='FORBIDDEN');
  assert.deepEqual(s.discoverNativeProducts(bp,{projectId:'p1'},()=>({decision:'DENY'})),[]);
  assert.deepEqual(s.discoverNativeProducts({...bp,tenantId:'b'},{projectId:'p1'},allow),[]);
 }finally{s.close()}
});

test('N01 two demands baseline the same published product without creating data work; revoked metadata authorization blocks baseline',async()=>{
 const s=createSqliteDemandStore(':memory:');
 try{
  const release=await setup(s);
  const component=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8')).cases[1].component;
  const business={tenantId:'a',actorId:'requester',roles:['BUSINESS'],projectIds:['p1','p2']};
  const plan={version:1,changes:[{action:'REUSE',baseProductRef:release.productRef,baseReleaseHash:release.subjectHash,targetProductRef:release.productRef,bindings:[{componentId:component.id,componentRevision:component.revision,portId:'monthly',consumptionRefs:component.consumptionRefs}]}]};
  for(const [id,projectId] of [['d1','p1'],['d2','p2']]){
   const command=(suffix)=>({demandId:id,commandId:id+suffix,idempotencyKey:id+suffix});
   s.submit(business,{...command('submit'),payload:{title:'Renewal',projectId,intake:{message:'Monthly renewal',sourceRefs:[],attachments:[]}}});
   s.advance(bp,{...command('claim'),expectedRevision:1,payload:{next:'ANALYZING'}});
   const intent=s.saveIntentDraft(bp,{...command('intent'),expectedRevision:2,intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly review'}]}});
   const input={...command('draft'),expectedRevision:3,intentRevision:1,intentHash:intent.contentHash,components:[component],productChangeSet:plan};
   assert.throws(()=>s.saveAgreementDraft(bp,input),e=>e.code==='CAPABILITY_UNAVAILABLE');
   assert.throws(()=>s.saveAgreementDraft(bp,{...input,productChangeSet:{...plan,changes:[{...plan.changes[0],baseReleaseHash:'0'.repeat(64)}]}},allow));
   assert.equal(s.get(bp,id).revision,3);
   const draft=s.saveAgreementDraft(bp,input,allow);
   assert.deepEqual(draft.productChangeSet,plan);
   assert.equal(draft.packages.length,0);
   s.advance(bp,{...command('review'),expectedRevision:4,payload:{next:'READY_FOR_REVIEW'}});
   const blocked=s.prepareAgreementBaseline(bp,id,1,()=>({decision:'DENY'}));
   assert.ok(blocked.blockers.includes('PRODUCT_REFERENCES_UNRESOLVED'));
   const prepared=s.prepareAgreementBaseline(bp,id,1,allow);
   assert.equal(prepared.subject.resolvedProductChanges[0].bindings[0].contractRef.id,contract.id);
   const req={...command('baseline'),expectedRevision:5,draftRevision:1,subjectHash:prepared.subjectHash};
   const permit=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,referencesResolved:true,authorizationId:'fixture'});
   assert.throws(()=>s.baselineAgreement(bp,req,permit,()=>({decision:'DENY'})));
   const baseline=s.baselineAgreement(bp,req,permit,allow);
   assert.deepEqual(baseline.resolvedProductChanges,prepared.subject.resolvedProductChanges);
   assert.equal(baseline.packages.length,0);
  }
  assert.deepEqual(s.getAgreementBaseline(bp,'d1').resolvedProductChanges,s.getAgreementBaseline(bp,'d2').resolvedProductChanges);
 }finally{s.close()}
});

test('N02 N03 CREATE and EXTEND require exact delegated change authority and exclusive product reservation',async()=>{
 const s=createSqliteDemandStore(':memory:');
 try{
  const release=await setup(s);
  const target=s.registerNativeRevision(owner,{domainId:'sales',document:{...product,version:'2.0.0'}}).ref;
  const created=s.registerNativeRevision(owner,{domainId:'sales',document:{...product,id:'new-renewal'}}).ref;
  const dataset=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8')).cases[0].component;
  const business={tenantId:'a',actorId:'requester',roles:['BUSINESS'],projectIds:['p1','p2']};
  const delegate=({principal,subject,subjectHash})=>({decision:'ALLOW',tenantId:principal.tenantId,actorId:principal.actorId,subjectHash,domainId:subject.targetProductRef.domainId,authorizationId:'fixture-domain-delegation'});
  const permit=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,referencesResolved:true,authorizationId:'fixture'});
  function draft(id,projectId,action,ref,base=release){
   const command=suffix=>({demandId:id,commandId:id+suffix,idempotencyKey:id+suffix});
   s.submit(business,{...command('submit'),payload:{title:'Renewal',projectId,intake:{message:'Monthly renewal',sourceRefs:[],attachments:[]}}});
   s.advance(bp,{...command('claim'),expectedRevision:1,payload:{next:'ANALYZING'}});
   const intent=s.saveIntentDraft(bp,{...command('intent'),expectedRevision:2,intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly review'}]}});
   const component={...dataset,action};
   const change={action,baseProductRef:action==='EXTEND'?base.productRef:null,baseReleaseHash:action==='EXTEND'?base.subjectHash:null,targetProductRef:ref,bindings:[{componentId:component.id,componentRevision:component.revision,portId:'monthly',consumptionRefs:component.consumptionRefs}]};
   const input={...command('draft'),expectedRevision:3,intentRevision:1,intentHash:intent.contentHash,components:[component],productChangeSet:{version:1,changes:[change]}};
   assert.throws(()=>s.saveAgreementDraft(bp,input,allow),e=>e.code==='CAPABILITY_UNAVAILABLE');
   s.saveAgreementDraft(bp,input,allow,delegate);
   s.advance(bp,{...command('review'),expectedRevision:4,payload:{next:'READY_FOR_REVIEW'}});
   const prepared=s.prepareAgreementBaseline(bp,id,1,allow,delegate);
   return {prepared,req:{...command('baseline'),expectedRevision:5,draftRevision:1,subjectHash:prepared.subjectHash}};
  }
  const a=draft('extend-a','p1','EXTEND',target),b=draft('extend-b','p2','EXTEND',target);
  assert.ok(!a.prepared.blockers.includes('PRODUCT_REFERENCES_UNRESOLVED'));
  assert.throws(()=>s.baselineAgreement(bp,a.req,permit,allow,()=>({decision:'DENY'})));
  const baseline=s.baselineAgreement(bp,a.req,permit,allow,delegate);
  assert.equal(baseline.resolvedProductChanges[0].productRef.version,'2.0.0');
  assert.equal(baseline.resolvedProductChanges[0].status,'CANDIDATE');
  const component=baseline.components[0];
  const handoff=s.handoffComponent(bp,{demandId:'extend-a',componentId:component.id,agreementHash:baseline.contentHash,expectedRevision:6,commandId:'handoff-a',idempotencyKey:'handoff-a'},({principal,subjectHash,subject})=>{
   assert.equal(subject.nativeProductDelivery[0].productRef.version,'2.0.0');
   assert.equal(subject.nativeProductDelivery[0].outputContractRefs[0].contractRef.id,contract.id);
   return {actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'handoff',ownerRole:'DATA_OWNER'};
  });
  assert.deepEqual(handoff.nativeProductDelivery,s.listComponentHandoffs(bp,'extend-a')[0].nativeProductDelivery);
  assert.equal(handoff.nativeProductDelivery[0].status,'CANDIDATE');
  assert.equal(handoff.nativeProductDelivery[0].dataAccessGranted,false);

  assert.throws(()=>s.baselineAgreement(bp,b.req,permit,allow,delegate));
  assert.equal(s.get(bp,'extend-b').revision,5);
  assert.throws(()=>s.getNativeRelease(owner,target),e=>e.code==='NOT_FOUND');
  const fresh=draft('create','p1','CREATE',created);
  assert.equal(s.baselineAgreement(bp,fresh.req,permit,allow,delegate).resolvedProductChanges[0].action,'CREATE');
  const consumptionReq={demandId:'extend-a',agreementHash:baseline.contentHash,expectedRevision:7,commandId:'consume-a',idempotencyKey:'consume-a'};
  const verify=({subjectHash})=>({subjectHash,independent:true,sourcesCurrent:true,evidenceRef:'fixture:consumption',componentResults:[{componentId:component.id,status:'PASS'}],keys:['month'],expected:[{month:'2026-11',count:1}],actual:[{month:'2026-11',count:1}]});
  assert.throws(()=>s.recordConsumptionVerification(bp,consumptionReq,verify),e=>e.code==='PRODUCT_RELEASE_REQUIRED');
  const prepared=s.prepareReservedNativeRelease(owner,{productRef:target,demandId:'extend-a',agreementHash:baseline.contentHash});
  assert.equal(prepared.eligible,true);
  const publish={productRef:target,demandId:'extend-a',agreementHash:baseline.contentHash,subjectHash:prepared.subjectHash};
  await recordFixtureQuality(s,owner,publish);
  const releasePermit=({principal,subjectHash,subject,qualityEvidence})=>({qualityEvidenceHash:qualityEvidence.batchHash,actorId:principal.actorId,subjectHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'release-owner',verification:{subjectHash,independent:true,status:'PASS',evidenceRef:'fixture:implementation-test',portIds:subject.release.profiles.map(p=>p.portId)}});
  assert.throws(()=>s.publishReservedNativeRelease(owner,publish,x=>({...releasePermit(x),humanConfirmed:false}),fixtureQualityPolicy),e=>e.code==='FORBIDDEN');
  const released=s.publishReservedNativeRelease(owner,publish,releasePermit,fixtureQualityPolicy);
  assert.equal(released.status,'PUBLISHED');
  assert.equal(released.productRef.version,'2.0.0');
  assert.deepEqual(s.publishReservedNativeRelease(owner,publish,()=>{throw Error('replay must not authorize')}),released);
  assert.equal(s.getNativeRelease(owner,target).subjectHash,released.subjectHash);
  assert.deepEqual(s.getNativeRelease(owner,release.productRef),release);
  assert.equal(s.getNativeActiveHead(owner,target).productRef.version,'2.0.0');
  const verified=s.recordConsumptionVerification(bp,consumptionReq,verify);
  assert.equal(verified.consumptionStatus,'PASS');
  const fulfilled=s.fulfillDemand(bp,{demandId:'extend-a',agreementHash:baseline.contentHash,expectedRevision:8,verificationRevision:verified.revision,commandId:'fulfill-a',idempotencyKey:'fulfill-a'},permit);
  assert.equal(fulfilled.status,'FULFILLED');
  const third=s.registerNativeRevision(owner,{domainId:'sales',document:{...product,version:'3.0.0'}}).ref;
  assert.throws(()=>draft('stale-base','p1','EXTEND',third),e=>e.code==='STALE_CONFIRMATION');
  const next=draft('extend-c','p2','EXTEND',third,released);
  const nextBaseline=s.baselineAgreement(bp,next.req,permit,allow,delegate);
  s.handoffComponent(bp,{demandId:'extend-c',componentId:component.id,agreementHash:nextBaseline.contentHash,expectedRevision:6,commandId:'handoff-c',idempotencyKey:'handoff-c'},({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'handoff',ownerRole:'DATA_OWNER'}));
  const thirdPrepared=s.prepareReservedNativeRelease(owner,{productRef:third,demandId:'extend-c',agreementHash:nextBaseline.contentHash});
  const thirdCommand={productRef:third,demandId:'extend-c',agreementHash:nextBaseline.contentHash,subjectHash:thirdPrepared.subjectHash};
  await recordFixtureQuality(s,owner,thirdCommand);
  const thirdRelease=s.publishReservedNativeRelease(owner,thirdCommand,releasePermit,fixtureQualityPolicy);
  assert.equal(s.getNativeActiveHead(owner,third).productRef.version,'3.0.0');
  assert.deepEqual(s.getNativeRelease(owner,target),released);
  assert.deepEqual(s.publishReservedNativeRelease(owner,publish,()=>{throw Error('old replay must not authorize')}),released);
  assert.equal(thirdRelease.status,'PUBLISHED');
  const fourth=s.registerNativeRevision(owner,{domainId:'sales',document:{...product,version:'4.0.0'}}).ref;
  const cancelled=draft('extend-d','p1','EXTEND',fourth,thirdRelease);
  const cancelledBaseline=s.baselineAgreement(bp,cancelled.req,permit,allow,delegate);
  const cancelRequest={productRef:fourth,demandId:'extend-d',agreementHash:cancelledBaseline.contentHash,reason:'Business cancelled the change'};
  const cancellation=s.prepareNativeChangeCancellation(owner,cancelRequest);
  const cancelCommand={...cancelRequest,subjectHash:cancellation.subjectHash};
  const cancelProof=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,workStopped:true,authorizationId:'fixture-cancel'});
  assert.throws(()=>s.cancelNativeChange(owner,cancelCommand,x=>({...cancelProof(x),workStopped:false})),e=>e.code==='FORBIDDEN');
  const revoked=s.cancelNativeChange(owner,cancelCommand,cancelProof);
  assert.equal(revoked.status,'CANCELLED');
  assert.deepEqual(s.cancelNativeChange(owner,cancelCommand,()=>{throw Error('replay must not authorize')}),revoked);
  assert.equal(s.getNativeActiveHead(owner,fourth).productRef.version,'3.0.0');
  assert.throws(()=>s.prepareReservedNativeRelease(owner,cancelRequest),e=>e.code==='NOT_FOUND');
  assert.throws(()=>s.handoffComponent(bp,{demandId:'extend-d',componentId:component.id,agreementHash:cancelledBaseline.contentHash,expectedRevision:6,commandId:'cancelled-handoff',idempotencyKey:'cancelled-handoff'},()=>{throw Error('must not authorize')}),e=>e.code==='PRODUCT_CHANGE_CANCELLED');
  const retry=draft('extend-e','p2','EXTEND',fourth,thirdRelease);
  assert.equal(s.baselineAgreement(bp,retry.req,permit,allow,delegate).resolvedProductChanges[0].productRef.version,'4.0.0');



 }finally{s.close()}
});

test('agent product gateway derives project from assigned demand, not model input',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'native-product-gateway-')),path=join(dir,'db.sqlite');
 const s=createSqliteDemandStore(path);
 const release=await setup(s);
 const business={tenantId:'a',actorId:'requester',roles:['BUSINESS'],projectIds:['p1','p2']};
 s.submit(business,{demandId:'d1',commandId:'s',idempotencyKey:'s',payload:{title:'Renewal',projectId:'p1',intake:{message:'Renewal',sourceRefs:[],attachments:[]}}});
 s.advance(bp,{demandId:'d1',commandId:'a',idempotencyKey:'a',expectedRevision:1,payload:{next:'ANALYZING'}});
 s.close();
 const gateway=createSqliteReviewGateway({path,authenticate:ctx=>ctx,authorizeProductMetadata:x=>x.projectId==='p1'?allow(x):{decision:'DENY'}});
 try{
  const products=await gateway.discoverDemandProducts(bp,{demandId:'d1',projectId:'p2',query:'renewal'});
  assert.equal(products.length,1);
  const result=await gateway.resolveDemandProductPort(bp,{demandId:'d1',projectId:'p2',productRef:release.productRef,releaseHash:release.subjectHash,portId:'monthly'});
  assert.deepEqual(result.contract,contract);
  await assert.rejects(()=>gateway.discoverDemandProducts({...bp,actorId:'other'},{demandId:'d1'}),e=>e.code==='FORBIDDEN');
  await assert.rejects(()=>gateway.discoverDemandProducts({...bp,projectIds:['p2']},{demandId:'d1'}),e=>e.code==='FORBIDDEN');
 }finally{gateway.close();rmSync(dir,{recursive:true,force:true})}
});

import {DatabaseSync} from 'node:sqlite';
test('host native registration and publication require authenticated domain owner and injected release authority',async()=>{
 const proof=({principal,subjectHash,subject,qualityEvidence})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'host-release',qualityEvidenceHash:qualityEvidence?.batchHash,verification:{subjectHash,independent:true,status:'PASS',evidenceRef:'fixture:host-proof',portIds:subject.profiles.map(p=>p.portId)}});
 const data=new DatabaseSync(':memory:');
 data.exec("CREATE TABLE duplicates(account_id TEXT)");
 let source={id:'renewal-snapshot',version:'1',contentHash:'a'.repeat(64)};
 const g=createSqliteReviewGateway({path:':memory:',authenticate:ctx=>ctx,authorizeNativeRelease:proof,
   resolveQualitySource:()=>source,
   executeQualityRule:async({rule,sourceRef})=>({ruleHash:rule.ruleHash,sourceRef,value:data.prepare(rule.query).get()['COUNT(*)'],executionRef:'fixture:sqlite-real-rule'})
 });
 try{
  await assert.rejects(()=>g.registerNativeRevision(bp,{domainId:'sales',document:product,roles:['DATA_OWNER']}),e=>e.code==='FORBIDDEN');
  await assert.rejects(()=>g.registerNativeRevision({...owner,domainIds:['finance']},{domainId:'sales',document:product}),e=>e.code==='FORBIDDEN');
  await g.registerNativeRevision(owner,{domainId:'sales',document:contract});
  const {ref}=await g.registerNativeRevision(owner,{domainId:'sales',document:product});
  const prepared=await g.prepareNativeRelease(owner,{productRef:ref});
  assert.equal(prepared.eligible,true);
  await assert.rejects(()=>g.publishNativeRelease(owner,{productRef:ref,subjectHash:'wrong'}),e=>e.code==='STALE_CONFIRMATION');
  await assert.rejects(()=>g.publishNativeRelease(owner,{productRef:ref,subjectHash:prepared.subjectHash}),e=>e.code==='QUALITY_EVIDENCE_REQUIRED');
  const passed=await g.executeNativeReleaseQuality(owner,{productRef:ref});
  assert.equal(passed.status,'PASS');
  data.exec("INSERT INTO duplicates VALUES ('a')");
  source={...source,version:'2',contentHash:'b'.repeat(64)};
  await assert.rejects(()=>g.publishNativeRelease(owner,{productRef:ref,subjectHash:prepared.subjectHash}),e=>e.code==='QUALITY_EVIDENCE_STALE');
  const failed=await g.executeNativeReleaseQuality(owner,{productRef:ref});
  assert.equal(failed.status,'FAIL');
  await assert.rejects(()=>g.publishNativeRelease(owner,{productRef:ref,subjectHash:prepared.subjectHash}),e=>e.code==='QUALITY_EVIDENCE_FAILED');
  data.exec('DELETE FROM duplicates');
  source={...source,version:'3',contentHash:'c'.repeat(64)};
  const repaired=await g.executeNativeReleaseQuality(owner,{productRef:ref});
  const release=await g.publishNativeRelease(owner,{productRef:ref,subjectHash:prepared.subjectHash});
  assert.equal(release.verification.qualityEvidenceHash,repaired.batchHash);
  assert.deepEqual(await g.getNativeQualityEvidence(owner,{productRef:ref,batchHash:failed.batchHash}),failed);
  assert.equal(release.status,'PUBLISHED');
  assert.deepEqual(await g.getNativeRelease(owner,{productRef:ref}),release);
  await assert.rejects(()=>g.getNativeRelease({...owner,domainIds:[]},{productRef:ref}),e=>e.code==='FORBIDDEN');
  await assert.rejects(()=>g.getNativeRelease({...owner,tenantId:'b'},{productRef:ref}),e=>e.code==='NOT_FOUND');
 }finally{g.close();data.close()}
 const noAuth=createSqliteReviewGateway({path:':memory:',authenticate:ctx=>ctx});
 try{
  await noAuth.registerNativeRevision(owner,{domainId:'sales',document:contract});
  const {ref}=await noAuth.registerNativeRevision(owner,{domainId:'sales',document:product});
  const p=await noAuth.prepareNativeRelease(owner,{productRef:ref});
  await assert.rejects(()=>noAuth.publishNativeRelease(owner,{productRef:ref,subjectHash:p.subjectHash,authorization:{humanConfirmed:true}}),e=>e.code==='CAPABILITY_UNAVAILABLE');
 }finally{noAuth.close()}
});

test('assigned BP can discover only explicitly delegated registered candidate versions, not authorize their use',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'native-candidate-gateway-')),path=join(dir,'db.sqlite');
 const s=createSqliteDemandStore(path);
 const release=await setup(s);
 const target=s.getNativeRevision(owner,s.registerNativeRevision(owner,{domainId:'sales',document:{...product,version:'2.0.0'}}).ref).ref;
 const business={tenantId:'a',actorId:'requester',roles:['BUSINESS'],projectIds:['p1','p2']};
 s.submit(business,{demandId:'candidate-d',commandId:'s',idempotencyKey:'s',payload:{title:'Renewal',projectId:'p1',intake:{message:'Renewal',sourceRefs:[],attachments:[]}}});
 s.advance(bp,{demandId:'candidate-d',commandId:'a',idempotencyKey:'a',expectedRevision:1,payload:{next:'ANALYZING'}});
 s.close();
 const gateway=createSqliteReviewGateway({path,authenticate:ctx=>ctx,authorizeProductMetadata:allow,authorizeCandidateMetadata:({principal,projectId,demandId,productRef})=>({decision:productRef.version==='2.0.0'&&projectId==='p1'?'ALLOW':'DENY',tenantId:principal.tenantId,actorId:principal.actorId,projectId,demandId,productRef})});
 try{
  const candidates=await gateway.discoverDemandProductCandidates(bp,{demandId:'candidate-d',projectId:'p2',query:'renewal'});
  assert.equal(candidates.length,1);
  assert.deepEqual(candidates[0].productRef,target);
  assert.equal(candidates[0].status,'CANDIDATE');
  assert.equal(candidates[0].authorized,false);
  assert.equal(candidates[0].dataAccessGranted,false);
  assert.deepEqual(candidates[0].baseProductRef,release.productRef);
  assert.equal(candidates[0].baseReleaseHash,release.subjectHash);
  await assert.rejects(()=>gateway.discoverDemandProductCandidates({...bp,actorId:'other'},{demandId:'candidate-d'}),e=>e.code==='FORBIDDEN');
  await assert.rejects(()=>gateway.discoverDemandProductCandidates({...bp,projectIds:['p2']},{demandId:'candidate-d'}),e=>e.code==='FORBIDDEN');
 }finally{gateway.close();rmSync(dir,{recursive:true,force:true})}
});

test('N03 one demand coordinates two product releases; partial publication cannot fulfill consumption',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'native-multi-product-')),path=join(dir,'db.sqlite');
 let s=createSqliteDemandStore(path);
 try{
  const base=await setup(s);
  const target=s.registerNativeRevision(owner,{domainId:'sales',document:{...product,version:'2.0.0'}}).ref;
  const otherContract={...contract,id:'finance-renewal'};
  s.registerNativeRevision(owner,{domainId:'sales',document:otherContract});
  const created=s.registerNativeRevision(owner,{domainId:'sales',document:{...product,id:'finance-product',outputPorts:[{id:'monthly',name:'monthly',contractId:otherContract.id,version:otherContract.version}]}}).ref;
  const template=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8')).cases[0].component;
  const dashboard=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8')).cases[4].component;
  const components=[{...template,id:'sales-data',action:'EXTEND'},{...template,id:'finance-data',action:'CREATE',consumptionRefs:['finance-review'],dependsOn:['sales-data']},{...dashboard,id:'finance-dashboard',dependsOn:['finance-data']}];
  const changes=components.slice(0,2).map((component,i)=>({action:component.action,baseProductRef:i===0?base.productRef:null,baseReleaseHash:i===0?base.subjectHash:null,targetProductRef:i===0?target:created,bindings:[{componentId:component.id,componentRevision:component.revision,portId:'monthly',consumptionRefs:component.consumptionRefs}]}));
  const business={tenantId:'a',actorId:'requester',roles:['BUSINESS'],projectIds:['p1']};
  const command=id=>({demandId:'multi',commandId:id,idempotencyKey:id});
  const delegate=({principal,subject,subjectHash})=>({decision:'ALLOW',tenantId:principal.tenantId,actorId:principal.actorId,subjectHash,domainId:subject.targetProductRef.domainId,authorizationId:'fixture-delegate'});
  const permit=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,referencesResolved:true,authorizationId:'fixture'});
  const handoffPermit=x=>({...permit(x),dependenciesReady:true,ownerRole:'DATA_OWNER'});
  const releasePermit=({principal,subjectHash,subject,qualityEvidence})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'release-owner',qualityEvidenceHash:qualityEvidence.batchHash,verification:{subjectHash,independent:true,status:'PASS',evidenceRef:'fixture:implementation',portIds:subject.release.profiles.map(p=>p.portId)}});
  s.submit(business,{...command('submit'),payload:{title:'Sales and finance renewal',projectId:'p1',intake:{message:'Compare sales and finance renewal',sourceRefs:[],attachments:[]}}});
  s.advance(bp,{...command('claim'),expectedRevision:1,payload:{next:'ANALYZING'}});
  const intent=s.saveIntentDraft(bp,{...command('intent'),expectedRevision:2,intent:{goal:'Renewal comparison',consumptionRequirements:[{scenario:'Sales review'},{scenario:'Finance review'}]}});
  s.saveAgreementDraft(bp,{...command('draft'),expectedRevision:3,intentRevision:1,intentHash:intent.contentHash,components,productChangeSet:{version:1,changes}},allow,delegate);
  s.advance(bp,{...command('review'),expectedRevision:4,payload:{next:'READY_FOR_REVIEW'}});
  const prepared=s.prepareAgreementBaseline(bp,'multi',1,allow,delegate);
  const baseline=s.baselineAgreement(bp,{...command('baseline'),expectedRevision:5,draftRevision:1,subjectHash:prepared.subjectHash},permit,allow,delegate);
  assert.equal(baseline.resolvedProductChanges.length,2);
  const handoff=(id,revision)=>s.handoffComponent(bp,{...command('handoff-'+id),componentId:id,agreementHash:baseline.contentHash,expectedRevision:revision},handoffPermit);
  assert.throws(()=>handoff('finance-data',6),e=>e.code==='DEPENDENCY_NOT_READY');
  handoff('sales-data',6);
  handoff('finance-data',7);
  handoff('finance-dashboard',8);
  const publish=async ref=>{
   const req={productRef:ref,demandId:'multi',agreementHash:baseline.contentHash};
   const prepared=s.prepareReservedNativeRelease(owner,req);
   assert.equal(prepared.eligible,true);
   await recordFixtureQuality(s,owner,req);
   return s.publishReservedNativeRelease(owner,{...req,subjectHash:prepared.subjectHash},releasePermit,fixtureQualityPolicy);
  };
  const first=await publish(target);
  const consume={...command('consume'),agreementHash:baseline.contentHash,expectedRevision:9};
  assert.throws(()=>s.recordConsumptionVerification(bp,consume,()=>{throw Error('verifier must not run')}),e=>e.code==='PRODUCT_RELEASE_REQUIRED');
  assert.equal(s.get(bp,'multi').revision,9);
  s.close();s=createSqliteDemandStore(path);
  const second=await publish(created);
  const data=new DatabaseSync(':memory:');
  let failed,verification,fulfilled;
  try{
   data.exec("CREATE TABLE finance(amount INTEGER,linked INTEGER); INSERT INTO finance VALUES (10000,1),(-3000,1),(-2000,0); CREATE TABLE sales(account TEXT); INSERT INTO sales VALUES ('A'),('A')");
   const verify=(repaired)=>({subject,subjectHash})=>{
    assert.deepEqual(subject.productReleases.map(x=>x.releaseHash),[first.subjectHash,second.subjectHash]);
    const sales=data.prepare('SELECT COUNT(DISTINCT account) AS n FROM sales').get().n;
    const finance=data.prepare('SELECT SUM(amount) AS n FROM finance WHERE linked=1').get().n;
    const displayed=data.prepare(repaired?'SELECT SUM(amount) AS n FROM finance WHERE linked=1':'SELECT SUM(amount) AS n FROM finance WHERE amount>0').get().n;
    return {subjectHash,independent:true,sourcesCurrent:true,evidenceRef:'fixture:multi-consumption-sql',componentResults:components.map(c=>({componentId:c.id,status:'PASS'})),keys:['month'],expected:[{month:'2026-11',sales,finance}],actual:[{month:'2026-11',sales,finance:displayed}]};
   };
   failed=s.recordConsumptionVerification(bp,consume,verify(false));
   assert.equal(failed.componentStatus,'PASS');
   assert.equal(failed.consumptionStatus,'FAIL');
   assert.throws(()=>s.fulfillDemand(bp,{...command('premature'),agreementHash:baseline.contentHash,expectedRevision:10,verificationRevision:failed.revision},permit),e=>e.code==='VERIFICATION_FAILED');
   const invalidate={...command('invalidate'),agreementHash:baseline.contentHash,expectedRevision:10,verificationRevision:failed.revision};
   const invalid=s.invalidateComponents(bp,invalidate,({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,evidenceRef:'fixture:wrong-dashboard-filter',impacts:[{componentId:'finance-dashboard',reason:'dashboard omitted linked reversals'}]}));
   assert.deepEqual(invalid.map(x=>x.componentId),['finance-dashboard']);
   assert.throws(()=>s.recordConsumptionVerification(bp,{...command('blocked-consume'),agreementHash:baseline.contentHash,expectedRevision:11},verify(true)),e=>e.code==='COMPONENT_REPAIR_REQUIRED');
   s.close();s=createSqliteDemandStore(path);
   const states=s.getComponentState(bp,'multi');
   assert.equal(states.find(x=>x.componentId==='finance-dashboard').status,'INVALIDATED');
   assert.equal(states.find(x=>x.componentId==='sales-data').status,'HANDED_OFF');
   assert.equal(states.find(x=>x.componentId==='finance-data').status,'HANDED_OFF');
   s.rehandoffComponent(bp,{...command('repair-dashboard'),componentId:'finance-dashboard',agreementHash:baseline.contentHash,expectedRevision:11,verificationRevision:failed.revision},x=>({...handoffPermit(x),implementationRef:'fixture:dashboard-filter-fixed'}));
   verification=s.recordConsumptionVerification(bp,{...command('consume-fixed'),agreementHash:baseline.contentHash,expectedRevision:12},verify(true));
   assert.equal(verification.consumptionStatus,'PASS');
   assert.equal(verification.productReleases.length,2);
   assert.deepEqual(verification.productReleases,failed.productReleases);
   assert.deepEqual(s.getNativeRelease(owner,target),first);
   assert.deepEqual(s.getNativeRelease(owner,created),second);
   assert.throws(()=>s.fulfillDemand(bp,{...command('stale-fulfill'),agreementHash:baseline.contentHash,expectedRevision:13,verificationRevision:failed.revision},permit),e=>e.code==='STALE_CONFIRMATION');
   fulfilled=s.fulfillDemand(bp,{...command('fulfill'),agreementHash:baseline.contentHash,expectedRevision:13,verificationRevision:verification.revision},permit);
   assert.equal(fulfilled.status,'FULFILLED');
  }finally{data.close()}
  s.close();s=createSqliteDemandStore(path);
  assert.deepEqual(s.getFulfillment(bp,'multi'),fulfilled);
  assert.deepEqual(s.listConsumptionVerifications(bp,'multi'),[failed,verification]);
 }finally{s.close();rmSync(dir,{recursive:true,force:true})}
});
