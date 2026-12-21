import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createSqliteReviewGateway} from '../src/sqlite-gateway.mjs';
import {createSqliteDemandStore} from '../src/sqlite-commands.mjs';
import {nativeDocumentHash} from '../src/native-contracts.mjs';
const owner={tenantId:'a',actorId:'owner',roles:['DATA_OWNER'],domainIds:['sales']};
const bp={tenantId:'a',actorId:'bp',roles:['DATA_BP'],projectIds:['p1','p2']};
const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'renewal',version:'1.0.0',domain:'sales',description:{purpose:'Monthly account review'},schema:[{name:'renewal',dataGranularityDescription:'One account per month',properties:[{name:'account_id',logicalType:'string'}],quality:[{type:'sql',query:'SELECT COUNT(*) FROM duplicates',mustBe:0}]}],slaProperties:[{property:'freshness',value:15,unit:'min'}],servers:[{server:'fixture',type:'custom'}]};
const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'sales-renewal',version:'1.0.0',domain:'sales',description:{purpose:'Monthly renewal review'},team:{name:'sales-data'},outputPorts:[{id:'monthly',name:'monthly',contractId:'renewal',version:'1.0.0'}]};
function setup(s){
 s.registerNativeRevision(owner,{domainId:'sales',document:contract});
 const ref=s.registerNativeRevision(owner,{domainId:'sales',document:product}).ref;
 const prepared=s.prepareNativeRelease(owner,{productRef:ref});
 const release=s.publishNativeRelease(owner,{productRef:ref,subjectHash:prepared.subjectHash},({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'approval',verification:{subjectHash,independent:true,status:'PASS',evidenceRef:'fixture:verification',portIds:['monthly']}}));
 s.registerNativeRevision(owner,{domainId:'sales',document:{...product,version:'2.0.0'}});
 return release;
}
const allow=({principal,projectId,productRef,portId})=>({decision:'ALLOW',tenantId:principal.tenantId,actorId:principal.actorId,projectId,productRef,portId});
test('N01 only released products are discoverable, two projects resolve same immutable reference',()=>{
 const s=createSqliteDemandStore(':memory:');
 try{
  const release=setup(s);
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

test('N01 two demands baseline the same published product without creating data work; revoked metadata authorization blocks baseline',()=>{
 const s=createSqliteDemandStore(':memory:');
 try{
  const release=setup(s);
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

test('N02 N03 CREATE and EXTEND require exact delegated change authority and exclusive product reservation',()=>{
 const s=createSqliteDemandStore(':memory:');
 try{
  const release=setup(s);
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
  const releasePermit=({principal,subjectHash,subject})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'release-owner',verification:{subjectHash,independent:true,status:'PASS',evidenceRef:'fixture:implementation-test',portIds:subject.release.profiles.map(p=>p.portId)}});
  assert.throws(()=>s.publishReservedNativeRelease(owner,publish,x=>({...releasePermit(x),humanConfirmed:false})),e=>e.code==='FORBIDDEN');
  const released=s.publishReservedNativeRelease(owner,publish,releasePermit);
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
  const thirdRelease=s.publishReservedNativeRelease(owner,{productRef:third,demandId:'extend-c',agreementHash:nextBaseline.contentHash,subjectHash:thirdPrepared.subjectHash},releasePermit);
  assert.equal(s.getNativeActiveHead(owner,third).productRef.version,'3.0.0');
  assert.deepEqual(s.getNativeRelease(owner,target),released);
  assert.deepEqual(s.publishReservedNativeRelease(owner,publish,()=>{throw Error('old replay must not authorize')}),released);
  assert.equal(thirdRelease.status,'PUBLISHED');


 }finally{s.close()}
});

test('agent product gateway derives project from assigned demand, not model input',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'native-product-gateway-')),path=join(dir,'db.sqlite');
 const s=createSqliteDemandStore(path);
 const release=setup(s);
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

test('candidate roster is scoped to assigned demand, exact published baseline and current metadata policy',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'candidate-roster-')),path=join(dir,'db.sqlite');
 const s=createSqliteDemandStore(path);
 const release=setup(s);
 const business={tenantId:'a',actorId:'requester',roles:['BUSINESS'],projectIds:['p1','p2']};
 for(const [demandId,projectId] of [['d1','p1'],['d2','p2']]){
  s.submit(business,{demandId,commandId:demandId+'s',idempotencyKey:demandId+'s',payload:{title:'Renewal',projectId,intake:{message:'Renewal',sourceRefs:[],attachments:[]}}});
  s.advance(bp,{demandId,commandId:demandId+'a',idempotencyKey:demandId+'a',expectedRevision:1,payload:{next:'ANALYZING'}});
 }
 const port={demandId:'d1',productRef:release.productRef,portId:'monthly',releaseHash:release.subjectHash};
 const baseHash=nativeDocumentHash(contract),request={port,baseHash};
 const doc={...contract,description:{purpose:'Updated purpose'}};
 const candidateHash=nativeDocumentHash(doc);
 const saved=s.saveContractChangeCandidate(bp,{...request,documentJson:JSON.stringify(doc),candidateHash,expectedRevision:2,commandId:'candidate1',idempotencyKey:'candidate1'},allow);
 const other=s.saveContractChangeCandidate(bp,{port:{...port,demandId:'d2'},baseHash,documentJson:JSON.stringify(doc),candidateHash,expectedRevision:2,commandId:'candidate2',idempotencyKey:'candidate2'},allow);
 s.close();
 let permitted=true;
 const gateway=createSqliteReviewGateway({path,authenticate:ctx=>ctx,authorizeProductMetadata:x=>permitted?allow(x):{decision:'DENY'}});
 try{
  assert.deepEqual(await gateway.listContractChangeCandidates(bp,request),{status:'available',projectId:'p1',demandId:'d1',baseHash,candidates:[{id:saved.id,contentHash:saved.contentHash,candidateHash}],hasMore:false,authorized:false});
  assert.equal((await gateway.listContractChangeCandidates(bp,{...request,port:{...port,demandId:'d2'}})).candidates[0].id,other.id);
  assert.equal((await gateway.getContractChangeCandidate(bp,{demandId:'d1',id:saved.id})).contentHash,saved.contentHash);
  await assert.rejects(()=>gateway.listContractChangeCandidates({...bp,projectIds:['p2']},request),e=>e.code==='FORBIDDEN');
  await assert.rejects(()=>gateway.listContractChangeCandidates({...bp,actorId:'other'},request),e=>e.code==='FORBIDDEN');
  await assert.rejects(()=>gateway.listContractChangeCandidates(bp,{...request,baseHash:'0'.repeat(64)}),e=>e.code==='STALE_CONFIRMATION');
  permitted=false;
  await assert.rejects(()=>gateway.listContractChangeCandidates(bp,request));
  await assert.rejects(()=>gateway.getContractChangeCandidate(bp,{demandId:'d1',id:saved.id}));
 }finally{gateway.close();rmSync(dir,{recursive:true,force:true})}
});

test('assigned work projection preserves project isolation and actual session bindings',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'assigned-work-')),path=join(dir,'db.sqlite');
 const s=createSqliteDemandStore(path);
 const business={tenantId:'a',actorId:'requester',roles:['BUSINESS'],projectIds:['p1','p2']};
 for(const [demandId,projectId] of [['d1','p1'],['d2','p2'],['d3','p1']]){
  s.submit(business,{demandId,commandId:demandId+'s',idempotencyKey:demandId+'s',payload:{title:'Renewal '+demandId,projectId,intake:{message:'Renewal',sourceRefs:[],attachments:[]}}});
  if(demandId!=='d3')s.advance(bp,{demandId,commandId:demandId+'a',idempotencyKey:demandId+'a',expectedRevision:1,payload:{next:'ANALYZING'}});
 }
 s.bindDemandSession(bp,'d1','session-1');
 s.close();
 const gateway=createSqliteReviewGateway({path,authenticate:ctx=>ctx});
 try{
  const roster=await gateway.listAssignedWork(bp);
  assert.equal(roster.status,'available');
  assert.equal(roster.hasMore,false);
  assert.deepEqual(roster.items.map(x=>[x.demandId,x.projectId,x.sessionId]),[['d1','p1','session-1'],['d2','p2',null]]);
  assert.equal(roster.items[0].title,'Renewal d1');
  assert.deepEqual((await gateway.listAssignedWork(bp,'session-1')).items, [roster.items[0]]);
  const scope={projectId:'p2',demandId:'d2'};
  assert.deepEqual((await gateway.listAssignedWork(bp,scope)).items,[roster.items[1]]);
  assert.deepEqual((await gateway.listAssignedWork(bp,{...scope,projectId:'p1'})).items,[]);
  assert.deepEqual((await gateway.listAssignedWork({...bp,projectIds:['p1']},scope)).items,[]);
  assert.deepEqual((await gateway.listAssignedWork({...bp,actorId:'another'},scope)).items,[]);
  assert.deepEqual((await gateway.listAssignedWork({...bp,tenantId:'b'},scope)).items,[]);
  await assert.rejects(()=>gateway.listAssignedWork(business,scope),e=>e.code==='FORBIDDEN');
  await assert.rejects(()=>gateway.listAssignedWork(bp,{...scope,sessionId:'session-1'}),e=>e.code==='INVALID_INPUT');
  assert.deepEqual((await gateway.listAssignedWork(bp,'missing')).items,[]);
  assert.deepEqual((await gateway.listAssignedWork({...bp,projectIds:['p2']},'session-1')).items,[]);
  assert.deepEqual((await gateway.listAssignedWork({...bp,actorId:'another'},'session-1')).items,[]);
  await assert.rejects(()=>gateway.listAssignedWork(bp,''),e=>e.code==='INVALID_INPUT');
  assert.deepEqual((await gateway.listAssignedWork({...bp,projectIds:['p2']})).items.map(x=>x.demandId),['d2']);
  assert.deepEqual((await gateway.listAssignedWork({...bp,actorId:'another'})).items,[]);
  assert.deepEqual((await gateway.listAssignedWork({...bp,tenantId:'b'})).items,[]);
  await assert.rejects(()=>gateway.listAssignedWork(business),e=>e.code==='FORBIDDEN');
 }finally{gateway.close();rmSync(dir,{recursive:true,force:true})}
});

test('component work is visible only to the exact authorized recipient and current project/role',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'professional-review-journal-')),path=join(dir,'requirements.db'),business={tenantId:'a',actorId:'requester',roles:['BUSINESS'],projectIds:['p1','p2']};
 const recipient={tenantId:'a',actorId:'dev-1',roles:['DATA_DEVELOPER'],projectIds:['p1']};
 const open=()=>createSqliteReviewGateway({path,authenticate:x=>x,authorizeBaseline:({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,authorizationId:'baseline'}),authorizeHandoff:({principal,subjectHash,subject})=>({actorId:principal.actorId,subjectHash,dependenciesReady:true,sourcesCurrent:true,authorizationId:'handoff',ownerRole:'DATA_DEVELOPER',...(subject.component.id==='assigned'?{recipient:{tenantId:'a',projectId:subject.projectId,actorId:'dev-1',role:'DATA_DEVELOPER'}}:{})})});
 let g=open();
 try{
  const empty={status:'available',items:[],hasMore:false,eligibleRoles:['DATA_DEVELOPER']};
  assert.deepEqual(await g.listProfessionalWork(recipient),{status:'unavailable'});
  assert.deepEqual(await g.listProfessionalWork(recipient,true),empty);
  for(const p of [{...recipient,roles:['BUSINESS']},{...recipient,roles:['DATA_BP']},{...recipient,roles:['DATA_BP','DATA_DEVELOPER']},{...recipient,projectIds:[]}]){
   assert.deepEqual(await g.listProfessionalWork(p,true),{status:'unavailable'});
  }
  for(const [demandId,projectId] of [['assigned-demand','p1'],['other-project','p2']]){
   const cmd=s=>({demandId,commandId:demandId+s,idempotencyKey:demandId+s});
   await g.submitDemand(business,{...cmd('submit'),projectId,title:'Order delivery',intake:{message:'Order duty',sourceRefs:[],attachments:[]}});
   await g.advanceDemand(bp,{...cmd('advance'),expectedRevision:1,next:'ANALYZING'});
   const intent=await g.saveIntentDraft(bp,{...cmd('intent'),expectedRevision:2,intent:{goal:'Order delivery',consumptionRequirements:[{scenario:'Order review'}]}});
   await g.saveAgreementDraft(bp,{...cmd('draft'),expectedRevision:3,intentRevision:1,intentHash:intent.contentHash,components:['assigned','role-only','role-only-later'].map(id=>({id,type:'DATASET',action:'CREATE',workScope:'DEVELOPMENT',specification:{name:id}}))});
   await g.advanceDemand(bp,{...cmd('review'),expectedRevision:4,next:'READY_FOR_REVIEW'});
   const ready=await g.prepareAgreementBaseline(bp,{demandId,draftRevision:1});
   const baseline=await g.baselineAgreement(bp,{...cmd('baseline'),expectedRevision:5,draftRevision:1,subjectHash:ready.subjectHash});
   const h=await g.handoffComponent(bp,{...cmd('assigned'),expectedRevision:6,agreementHash:baseline.contentHash,componentId:'assigned'});
   assert.deepEqual(h.recipient,{tenantId:'a',projectId,actorId:'dev-1',role:'DATA_DEVELOPER'});
   await g.handoffComponent(bp,{...cmd('old'),expectedRevision:7,agreementHash:baseline.contentHash,componentId:'role-only'});
  }
  const frame=await g.listProfessionalWork(recipient);
  assert.equal(frame.status,'available');
  assert.equal(frame.items.length,1);
  assert.deepEqual(await g.listProfessionalWork(recipient,true),frame);
  for(const p of [{...recipient,actorId:'dev-2'},{...recipient,tenantId:'b'},{...recipient,projectIds:['p3']}]){
   assert.deepEqual(await g.listProfessionalWork(p,true),empty);
  }
  const item=frame.items[0];
  assert.deepEqual([item.projectId,item.demandId,item.componentId,item.ownerRole,item.state],['p1','assigned-demand','assigned','DATA_DEVELOPER','HANDED_OFF']);
  assert.equal(item.specificationJson,JSON.stringify({name:'assigned'}));
  assert.equal(item.authorized,false);
  assert.ok(!('recipient' in item));
  const {projectId,demandId,componentId,agreementHash,subjectHash,ownerRole}=item;
  const exact={projectId,demandId,componentId,agreementHash,subjectHash,ownerRole};
  assert.deepEqual(await g.readProfessionalWork(recipient,exact),{status:'available',items:[item],hasMore:false});
  for(const input of [{...exact,projectId:'p2'},{...exact,demandId:'other-project'},{...exact,componentId:'role-only'},{...exact,subjectHash:'0'.repeat(64)},{...exact,agreementHash:'0'.repeat(64)},{...exact,ownerRole:'BI_OWNER'}])assert.deepEqual(await g.readProfessionalWork(recipient,input),{status:'unavailable'});
  for(const p of [{...recipient,actorId:'dev-2'},{...recipient,tenantId:'b'},{...recipient,roles:['BUSINESS']},{...recipient,projectIds:['p2']}])assert.deepEqual(await g.readProfessionalWork(p,exact),{status:'unavailable'});
  await assert.rejects(()=>g.readProfessionalWork(recipient,{...exact,actorId:recipient.actorId}),e=>e.code==='INVALID_INPUT');

  for(const p of [{...recipient,actorId:'dev-2'},{...recipient,tenantId:'b'},{...recipient,roles:['BUSINESS']},{...recipient,projectIds:[]}]){
   assert.deepEqual(await g.listProfessionalWork(p),{status:'unavailable'});
  }
  assert.equal((await g.listProfessionalWork({...recipient,projectIds:['p2']})).items[0].projectId,'p2');
  await assert.rejects(()=>g.listComponentHandoffs(recipient,{demandId:'assigned-demand'}),e=>e.code==='FORBIDDEN');
  const reference={...exact,kind:'DataOSProfessionalReference',aggregateRevision:item.aggregateRevision,state:item.state,authorized:false};
  const first={reference,requestId:'review-1',questionHash:'a'.repeat(64),sessionId:'native-session-1',executionId:'owner-token-1'};
  const focus={kind:'DataOSProfessionalFocus',reference,target:'spec',authorized:false};
  assert.equal(await g.readProfessionalReview(recipient,reference),null);
  assert.equal(await g.reserveProfessionalReview(recipient,first),'reserved');
  assert.deepEqual(await g.readProfessionalReview(recipient,reference),{requestId:'review-1',status:'UNKNOWN'});
  assert.equal(await g.reserveProfessionalReview(recipient,first),'duplicate');
  assert.equal(await g.reserveProfessionalReview(recipient,{...first,sessionId:'other-session',executionId:'other-token'}),'duplicate');
  await assert.rejects(()=>g.reserveProfessionalReview(recipient,{...first,questionHash:'b'.repeat(64)}),e=>e.code==='IDEMPOTENCY_CONFLICT');
  for(const p of [{...recipient,actorId:'dev-2'},{...recipient,tenantId:'b'},{...recipient,roles:['BUSINESS']},{...recipient,projectIds:['p2']}]){
   await assert.rejects(()=>g.reserveProfessionalReview(p,first),e=>e.code==='FORBIDDEN');
   await assert.rejects(()=>g.readProfessionalReview(p,reference),e=>e.code==='FORBIDDEN');
  }
  const stale={...reference,aggregateRevision:item.aggregateRevision-1};
  await assert.rejects(()=>g.reserveProfessionalReview(recipient,{...first,requestId:'stale',reference:stale}),e=>e.code==='FORBIDDEN');
  await assert.rejects(()=>g.readProfessionalReview(recipient,stale),e=>e.code==='FORBIDDEN');
  g.close();g=open();
  assert.deepEqual(await g.readProfessionalReview(recipient,reference),{requestId:'review-1',status:'UNKNOWN'});
  assert.equal(await g.reserveProfessionalReview(recipient,first),'duplicate');
  const settle={reference,requestId:first.requestId,sessionId:first.sessionId,executionId:first.executionId,outcome:'ADVISED',focus};
  assert.equal(await g.settleProfessionalReview(recipient,{...settle,executionId:'other-token'}),false);
  assert.equal(await g.settleProfessionalReview(recipient,{...settle,sessionId:'other-session'}),false);
  await assert.rejects(()=>g.settleProfessionalReview(recipient,{...settle,focus:{...focus,target:'operate'}}),e=>e.code==='INVALID_INPUT');
  await assert.rejects(()=>g.settleProfessionalReview(recipient,{...settle,focus:{...focus,target:'input',obligationId:'missing'}}),e=>e.code==='INVALID_INPUT');
  const second={...first,requestId:'review-2',executionId:'owner-token-2'};
  assert.equal(await g.reserveProfessionalReview(recipient,second),'reserved');
  assert.equal(await g.settleProfessionalReview(recipient,settle),false);
  assert.equal(await g.settleProfessionalReview(recipient,{...settle,requestId:second.requestId,executionId:second.executionId}),true);
  assert.equal(await g.settleProfessionalReview(recipient,{...settle,requestId:second.requestId,executionId:second.executionId}),false);
  g.close();g=open();
  assert.deepEqual(await g.readProfessionalReview(recipient,reference),{requestId:'review-2',status:'ADVISED',focus});
  assert.equal((await g.listProfessionalWork(recipient)).items[0].aggregateRevision,item.aggregateRevision);
  const third={...first,requestId:'review-3',executionId:'owner-token-3'};
  assert.equal(await g.reserveProfessionalReview(recipient,third),'reserved');
  await g.handoffComponent(bp,{demandId,commandId:'late-handoff',idempotencyKey:'late-handoff',expectedRevision:item.aggregateRevision,agreementHash,componentId:'role-only-later'});
  const current=(await g.listProfessionalWork(recipient)).items[0];
  assert.equal(current.aggregateRevision,item.aggregateRevision+1);
  const newest={...reference,aggregateRevision:current.aggregateRevision};
  await assert.rejects(()=>g.readProfessionalReview(recipient,reference),e=>e.code==='FORBIDDEN');
  assert.equal(await g.readProfessionalReview(recipient,newest),null);
  const staleSettle={reference,requestId:third.requestId,sessionId:third.sessionId,executionId:third.executionId};
  await assert.rejects(()=>g.settleProfessionalReview(recipient,{...staleSettle,outcome:'ADVISED',focus}),e=>e.code==='FORBIDDEN');
  assert.equal(await g.settleProfessionalReview(recipient,{...staleSettle,outcome:'STOPPED'}),true);
  assert.equal(await g.settleProfessionalReview(recipient,{...staleSettle,outcome:'UNKNOWN'}),false);
  assert.equal(await g.readProfessionalReview(recipient,newest),null);
  assert.equal((await g.listProfessionalWork(recipient)).items[0].aggregateRevision,current.aggregateRevision);
  const inspector=new DatabaseSync(path);
  try{
   assert.deepEqual(inspector.prepare('SELECT request_id,status FROM professional_review_journal ORDER BY seq').all().map(r=>[r.request_id,r.status]),[['review-1','UNKNOWN'],['review-2','ADVISED'],['review-3','STOPPED']]);
   assert.throws(()=>inspector.exec("UPDATE professional_review_journal SET status='UNKNOWN',focus=NULL WHERE request_id='review-2'"),/immutable review reservation or outcome/);
   assert.throws(()=>inspector.exec("DELETE FROM professional_review_journal WHERE request_id='review-1'"),/immutable review reservation/);
   assert.throws(()=>inspector.exec("INSERT OR REPLACE INTO professional_review_journal SELECT seq,tenant_id,'replacement',project_id,demand_id,component_id,actor_id,reference,question_hash,session_id,execution_id,status,focus FROM professional_review_journal WHERE request_id='review-1'"),/immutable review reservation/);
  }finally{inspector.close()}

 }finally{g.close();rmSync(dir,{recursive:true,force:true})}
});

test('assigned work surfaces only unacknowledged durable resume events for the authorized binding',async()=>{
 const g=createSqliteReviewGateway({path:':memory:',authenticate:ctx=>ctx});
 const business={tenantId:'a',actorId:'requester',roles:['BUSINESS'],projectIds:['p1','p2']},id='handoff';
 const cmd=(suffix)=>({demandId:id,commandId:suffix,idempotencyKey:suffix});
 try{
  await g.submitDemand(business,{...cmd('submit'),projectId:'p1',title:'Renewal follow-up',intake:{message:'Monthly renewal',sourceRefs:[],attachments:[]}});
  await g.advanceDemand(bp,{...cmd('claim'),expectedRevision:1,next:'ANALYZING'});
  const intent=await g.saveIntentDraft(bp,{...cmd('intent'),expectedRevision:2,intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly review'}]}});
  await g.bindDemandSession(bp,{demandId:id,sessionId:'session-handoff'});
  await g.reportIssueDraft(bp,{...cmd('issue'),expectedRevision:3,issueId:'q',question:'Which grain?',intentRevision:intent.revision,intentHash:intent.contentHash});
  const question=await g.requestIssueCollaboration(bp,{...cmd('request'),expectedRevision:4,issueId:'q',requestId:'q',targetRole:'BUSINESS',reason:'Scope needed'});
  assert.equal((await g.listAssignedWork(bp)).items[0].resumePending,undefined);
  await g.answerBusinessQuestion(business,{requestId:'q',subjectRevision:question.subjectRevision,subjectHash:question.subjectHash,answer:'Account',commandId:'answer',idempotencyKey:'answer'});
  const row=(await g.listAssignedWork(bp)).items[0];
  assert.equal(row.resumePending,true);
  assert.equal(row.sessionId,'session-handoff');
  assert.equal((await g.listAssignedWork(bp,'session-handoff')).items[0].resumePending,true);
  const exact={projectId:'p1',demandId:id};
  assert.deepEqual((await g.listAssignedWork(bp,exact)).items,[row]);
  assert.deepEqual((await g.listAssignedWork(bp,{...exact,projectId:'p2'})).items,[]);
  assert.deepEqual((await g.listAssignedWork({...bp,actorId:'other'},exact)).items,[]);
  assert.deepEqual((await g.listAssignedWork({...bp,tenantId:'other'},exact)).items,[]);
  assert.deepEqual((await g.listAssignedWork({...bp,projectIds:['p2']})).items,[]);
  assert.deepEqual((await g.listAssignedWork({...bp,actorId:'other'})).items,[]);
  assert.deepEqual((await g.listAssignedWork({...bp,tenantId:'other'})).items,[]);
  await assert.rejects(()=>g.listAssignedWork(business),e=>e.code==='FORBIDDEN');
  const events=await g.pendingResumeEvents(bp,{demandId:id,limit:1});
  assert.equal(events.length,1);
  await assert.rejects(()=>g.acknowledgeResume(bp,{demandId:id,eventId:events[0].eventId,sessionId:'foreign'}));
  assert.equal((await g.listAssignedWork(bp)).items[0].resumePending,true);
  await g.acknowledgeResume(bp,{demandId:id,eventId:events[0].eventId,sessionId:'session-handoff'});
  const after=(await g.listAssignedWork(bp)).items[0];
  assert.equal(after.resumePending,undefined);
  assert.equal(after.revision,row.revision,'receipt is not a demand mutation or completion');
  assert.deepEqual((await g.listAssignedWork(bp,exact)).items,[after]);
  assert.deepEqual((await g.listAssignedWork(bp,'session-handoff')).items,[after]);
 }finally{g.close()}
});

test('domain owner lists immutable product/contract revisions independently of project, with exact publication evidence',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'native-owner-inventory-')),path=join(dir,'db.sqlite');
 let gateway,current=owner;
 try{
  const store=createSqliteDemandStore(path);
  let release,contractRef,candidate,foreignRef;
  try{
   release=setup(store);
   contractRef=store.registerNativeRevision(owner,{domainId:'sales',document:contract}).ref;
   candidate=store.registerNativeRevision(owner,{domainId:'sales',document:{...product,version:'2.0.0'}}).ref;
   store.registerNativeRevision({...owner,domainIds:['finance']},{domainId:'finance',document:{...contract,domain:'finance',id:'finance-contract'}});
   foreignRef=store.registerNativeRevision({...owner,tenantId:'b'},{domainId:'sales',document:{...contract,id:'foreign-contract'}}).ref;
  }finally{store.close()}
  const open=()=>createSqliteReviewGateway({path,authenticate:()=>current});
  gateway=open();
  const expected=[
   {ref:contractRef,name:'renewal',publication:{status:'NOT_APPLICABLE'}},
   {ref:release.productRef,name:'sales-renewal',publication:{status:'PUBLISHED',releaseHash:release.subjectHash}},
   {ref:candidate,name:'sales-renewal',publication:{status:'NOT_PUBLISHED'}}
  ];
  const inventory=await gateway.listOwnedNativeRevisions({}, {domainId:'sales'});
  assert.deepEqual(inventory,{status:'available',domainId:'sales',items:expected,hasMore:false,authorized:false,dataAccessGranted:false});
  assert.deepEqual(await gateway.listOwnedNativeRevisions({}, {domainId:'sales',limit:2}),{...inventory,items:expected.slice(0,2),hasMore:true});
  const detail=await gateway.readOwnedNativeRevision({},release.productRef);
  assert.deepEqual(detail,{revision:{ref:release.productRef,document:product,status:'CANDIDATE',authorized:false},publication:expected[1].publication,authorized:false,dataAccessGranted:false});
  // Publication never changes the registered document or authorizes a data-plane read.
  assert.deepEqual((await gateway.readOwnedNativeRevision({},candidate)).publication,{status:'NOT_PUBLISHED'});
  assert.deepEqual((await gateway.readOwnedNativeRevision({},contractRef)).publication,{status:'NOT_APPLICABLE'});
  gateway.close();gateway=open();
  current={...owner,projectIds:['elsewhere']};
  assert.deepEqual(await gateway.listOwnedNativeRevisions({}, {domainId:'sales'}),inventory);
  assert.deepEqual(await gateway.readOwnedNativeRevision({},release.productRef),detail);
  const denied=error=>error.code==='FORBIDDEN';
  current={...owner,domainIds:['finance']};
  await assert.rejects(()=>gateway.listOwnedNativeRevisions({domainIds:['sales']},{domainId:'sales'}),denied);
  await assert.rejects(()=>gateway.readOwnedNativeRevision({},release.productRef),denied);
  current={...owner,roles:['DATA_BP'],projectIds:['p1']};
  await assert.rejects(()=>gateway.listOwnedNativeRevisions({}, {domainId:'sales'}),denied);
  current={...owner,domainIds:['sales',null]};
  await assert.rejects(()=>gateway.readOwnedNativeRevision({},release.productRef),denied);
  current={...owner,domainIds:undefined};
  await assert.rejects(()=>gateway.listOwnedNativeRevisions({}, {domainId:'sales'}),denied);
  current=owner;
  await assert.rejects(()=>gateway.readOwnedNativeRevision({},foreignRef),e=>e.code==='NOT_FOUND');
  await assert.rejects(()=>gateway.readOwnedNativeRevision({},{...release.productRef,contentHash:'0'.repeat(64)}),e=>e.code==='NATIVE_HASH_MISMATCH');
  await assert.rejects(()=>gateway.listOwnedNativeRevisions({},{domainId:'sales',tenantId:'b'}),e=>e.code==='INVALID_INPUT');
  await assert.rejects(()=>gateway.listOwnedNativeRevisions({},{domainId:'sales',limit:101}),e=>e.code==='INVALID_INPUT');
  current={...owner,tenantId:'b'};
  assert.deepEqual((await gateway.listOwnedNativeRevisions({}, {domainId:'sales'})).items,[{ref:foreignRef,name:'foreign-contract',publication:{status:'NOT_APPLICABLE'}}]);
  await assert.rejects(()=>gateway.readOwnedNativeRevision({},release.productRef),e=>e.code==='NOT_FOUND');
 }finally{gateway?.close();rmSync(dir,{recursive:true,force:true});}
});
