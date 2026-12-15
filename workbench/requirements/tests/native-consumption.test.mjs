import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSqliteDemandStore} from '../src/sqlite-commands.mjs';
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
