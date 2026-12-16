import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareContractChangeArtifact} from './contract-change-artifact.mjs';
import {nativeDocumentHash} from './native-contracts.mjs';
const baseline={kind:'DataContract',apiVersion:'v3.2.0',id:'orders',version:'1.0.0',name:'Orders'};
const contractRef={kind:'DataContract',domainId:'sales',id:baseline.id,version:baseline.version,contentHash:nativeDocumentHash(baseline)};
const productRef={kind:'DataProduct',domainId:'sales',id:'orders-product',version:'1',contentHash:'a'.repeat(64)};
const releaseHash='b'.repeat(64);
const published={productRef,releaseHash,portId:'out',contractRef,contract:baseline,authorized:false,dataAccessGranted:false};
const scope={tenantId:'t',projectId:'p',demandId:'d',actorId:'bp'};
const request={port:{demandId:'d',productRef,releaseHash,portId:'out'},baseHash:contractRef.contentHash,documentJson:JSON.stringify({...baseline,name:'Revised orders'})};
test('candidate is project scoped and does not publish an asset',()=>{
 const result=prepareContractChangeArtifact(scope,request,published);
 assert.equal(result.status,'CANDIDATE');
 assert.equal(result.authorized,false);
 assert.equal(result.tenantId,'t');
 assert.equal(result.projectId,'p');
 assert.deepEqual(result.base.contractRef,contractRef);
 assert.equal(result.document.name,'Revised orders');
 assert.equal(result.candidateHash,nativeDocumentHash(result.document));
});
test('rejects stale baseline, mismatched scope, and identity mutation',()=>{
 for(const bad of [{...request,baseHash:'0'.repeat(64)},{...request,port:{...request.port,demandId:'other'}},{...request,documentJson:JSON.stringify({...baseline,id:'other'})}]){
  assert.throws(()=>prepareContractChangeArtifact(scope,bad,published));
 }
});
test('rejects invalid schema, cross tenant mutation and unauthorized projection',()=>{
 assert.throws(()=>prepareContractChangeArtifact(scope,{...request,documentJson:JSON.stringify({...baseline,schema:'bad'})},published));
 assert.throws(()=>prepareContractChangeArtifact(scope,{...request,documentJson:JSON.stringify({...baseline,tenant:'other'})},published));
 assert.throws(()=>prepareContractChangeArtifact(scope,request,{...published,dataAccessGranted:true}));
});
