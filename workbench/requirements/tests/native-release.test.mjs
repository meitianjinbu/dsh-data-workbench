import test from 'node:test';
import assert from 'node:assert/strict';
import {createSqliteDemandStore} from '../src/sqlite-commands.mjs';
import {recordFixtureQuality,fixtureQualityPolicy,fixtureQualitySource} from '../src/fixture-quality-execution.mjs';
const owner={tenantId:'a',actorId:'owner',roles:['DATA_OWNER'],domainIds:['sales'],projectIds:['p1']};
const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'renewal',version:'1.0.0',domain:'sales',description:{purpose:'Monthly account review'},schema:[{name:'renewal',dataGranularityDescription:'One account per month',properties:[{name:'account_id',logicalType:'string'}],quality:[{id:'unique-account-month',type:'sql',query:'SELECT COUNT(*) FROM duplicates',mustBe:0}]}],slaProperties:[{property:'freshness',value:15,unit:'min'}],servers:[{server:'fixture',type:'custom'}]};
const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'sales-renewal',version:'1.0.0',domain:'sales',description:{purpose:'Monthly renewal review'},team:{name:'sales-data'},outputPorts:[{id:'monthly',name:'monthly',contractId:'renewal',version:'1.0.0'}]};
const proof=({principal,subjectHash,subject,qualityEvidence})=>({qualityEvidenceHash:qualityEvidence?.batchHash,actorId:principal.actorId,subjectHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'approval',verification:{subjectHash,independent:true,status:'PASS',evidenceRef:'fixture:verification',portIds:subject.ports.outputPorts.map(p=>p.portId)}});
function setup(store,doc=contract){
 store.registerNativeRevision(owner,{domainId:'sales',document:doc});
 return store.registerNativeRevision(owner,{domainId:'sales',document:product}).ref;
}
test('release is immutable, exact and separate from candidate registration',async()=>{
 const store=createSqliteDemandStore(':memory:');
 try{
  const ref=setup(store),r={productRef:ref};
  const prepared=store.prepareNativeRelease(owner,r);
  assert.equal(prepared.eligible,true);
  assert.equal(prepared.authorized,false);
  const command={...r,subjectHash:prepared.subjectHash};
  assert.throws(()=>store.publishNativeRelease(owner,command),e=>e.code==='CAPABILITY_UNAVAILABLE');
  assert.throws(()=>store.publishNativeRelease(owner,command,proof),e=>e.code==='CAPABILITY_UNAVAILABLE');
  assert.throws(()=>store.publishNativeRelease(owner,command,proof,{...fixtureQualityPolicy,required:false}),e=>e.code==='QUALITY_EVIDENCE_REQUIRED');
  const evidence=await recordFixtureQuality(store,owner,r);
  assert.equal(evidence.status,'PASS');
  assert.throws(()=>store.publishNativeRelease(owner,command,x=>({...proof(x),humanConfirmed:false}),fixtureQualityPolicy),e=>e.code==='FORBIDDEN');
  assert.throws(()=>store.publishNativeRelease(owner,command,x=>({...proof(x),verification:{...proof(x).verification,independent:false}}),fixtureQualityPolicy),e=>e.code==='FORBIDDEN');
  let source=fixtureQualitySource();
  assert.throws(()=>store.publishNativeRelease(owner,command,x=>{
   source={...source,version:'2'};
   return proof(x);
  },{resolveSource:()=>source}),e=>e.code==='QUALITY_EVIDENCE_STALE');
  assert.throws(()=>store.getNativeRelease(owner,ref),e=>e.code==='NOT_FOUND');
  const release=store.publishNativeRelease(owner,command,proof,fixtureQualityPolicy);
  assert.equal(release.verification.qualityEvidenceHash,evidence.batchHash);
  assert.equal(release.status,'PUBLISHED');
  assert.deepEqual(store.getNativeRelease(owner,ref),release);
  assert.equal(store.getNativeRevision(owner,ref).status,'CANDIDATE');
  assert.deepEqual(store.publishNativeRelease(owner,command,()=>{throw Error('must not reauthorize')}),release);
  assert.throws(()=>store.publishNativeRelease(owner,{...command,subjectHash:'wrong'},proof),e=>e.code==='STALE_CONFIRMATION');
 }finally{store.close()}
});
test('publication rejects incomplete profiles and unauthorized owners',()=>{
 const store=createSqliteDemandStore(':memory:');
 try{
  const ref=setup(store,{...contract,schema:[]});
  const r={productRef:ref},prepared=store.prepareNativeRelease(owner,r);
  assert.equal(prepared.eligible,false);
  assert.throws(()=>store.publishNativeRelease(owner,{...r,subjectHash:prepared.subjectHash},proof),e=>e.code==='NATIVE_RELEASE_GATE_REQUIRED');
  assert.throws(()=>store.prepareNativeRelease({...owner,roles:['DATA_BP']},r),e=>e.code==='FORBIDDEN');
 }finally{store.close()}
});
