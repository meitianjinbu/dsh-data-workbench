import test from 'node:test';
import assert from 'node:assert/strict';
import {readAuthorizedPortView} from './authorized-port-view.mjs';
import {nativeDocumentHash} from '../requirements/src/native-contracts.mjs';
const contract={kind:'DataContract',apiVersion:'v3.2.0',id:'risk',version:'1'};
const contractRef={kind:'DataContract',domainId:'sales',id:'risk',version:'1',contentHash:nativeDocumentHash(contract)};
const productRef={kind:'DataProduct',domainId:'sales',id:'renewal',version:'2',contentHash:'a'.repeat(64)};
const request={demandId:'d1',productRef,portId:'public',releaseHash:'b'.repeat(64)};
const response={productRef,portId:'public',releaseHash:request.releaseHash,contractRef,contract,productContext:{name:'Renewal',description:{purpose:'Risk'},portDescription:'Public'},authorized:false,dataAccessGranted:false};
test('projects only the authorized port and preserves exact contract identity',async()=>{
 const gateway={async resolveDemandProductPort(context,r){assert.equal(context,'trusted');assert.deepEqual(r,request);return {...response,secret:'private',otherPorts:[{id:'private'}]}}};
 const view=await readAuthorizedPortView(gateway,'trusted',request,new AbortController().signal);
 assert.equal(view.kind,'AUTHORIZED_PORT_VIEW');
 assert.equal(view.port.id,'public');
 assert.equal(view.contractRef.contentHash,contractRef.contentHash);
 assert.equal(view.dataAccessGranted,false);
 assert.equal(view.authorized,false);
 assert.equal(Object.hasOwn(view,'secret'),false);
 assert.equal(Object.hasOwn(view,'otherPorts'),false);
 assert.equal(Object.hasOwn(view,'document'),false);
});
test('rejects mismatched identities, modified contract and stale release',async()=>{
 for(const change of [{portId:'private'},{releaseHash:'c'.repeat(64)},{contract:{...contract,name:'tampered'}},{productRef:{...productRef,version:'3'}}]){
 const gateway={async resolveDemandProductPort(){return {...response,...change}}};
 await assert.rejects(readAuthorizedPortView(gateway,'trusted',request,new AbortController().signal),/RESOURCE_MISMATCH/);
 }
});
test('authorization failures propagate and cancellation prevents stale delivery',async()=>{
 await assert.rejects(readAuthorizedPortView({async resolveDemandProductPort(){throw Error('FORBIDDEN')}},'trusted',request,new AbortController().signal),/FORBIDDEN/);
 const c=new AbortController();
 await assert.rejects(readAuthorizedPortView({async resolveDemandProductPort(){c.abort();return response}},'trusted',request,c.signal),{name:'AbortError'});
});
