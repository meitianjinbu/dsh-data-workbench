import test from 'node:test';
import assert from 'node:assert/strict';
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
