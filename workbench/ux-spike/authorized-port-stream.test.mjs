import test from 'node:test';
import assert from 'node:assert/strict';
import {openAuthorizedPortStream} from './authorized-port-stream.mjs';
import {nativeDocumentHash} from '../requirements/src/native-contracts.mjs';
const productRef={kind:'DataProduct',domainId:'sales',id:'p',version:'1',contentHash:'a'.repeat(64)};
const contract={kind:'DataContract',id:'c',version:'1'};
const contractRef={kind:'DataContract',domainId:'sales',id:'c',version:'1',contentHash:nativeDocumentHash(contract)};
const request={demandId:'d',productRef,portId:'out',releaseHash:'b'.repeat(64)};
const response={productRef,contractRef,contract,portId:'out',releaseHash:request.releaseHash,productContext:{name:'Product',portDescription:'Output'},authorized:false,dataAccessGranted:false};
test('rechecks current permission on invalidation and clears revoked view',async()=>{
 let allowed=true,calls=0;
 const gateway={async resolveDemandProductPort(){calls++;if(!allowed)throw Error('FORBIDDEN');return response}};
 async function* changes(){allowed=false;yield 'changed'}
 const frames=[];
 for await(const frame of openAuthorizedPortStream({gateway,context:{},request,changes:changes(),signal:new AbortController().signal}))frames.push(frame);
 assert.equal(calls,2);assert.equal(frames[0].status,'available');assert.deepEqual(frames[1],{status:'unavailable'});
});
test('ending the change feed clears content rather than retaining a stale frame',async()=>{
 async function* changes(){}
 const frames=[];
 for await(const frame of openAuthorizedPortStream({gateway:{async resolveDemandProductPort(){return response}},context:{},request,changes:changes(),signal:new AbortController().signal}))frames.push(frame);
 assert.deepEqual(frames.map(x=>x.status),['available','unavailable']);
});
test('cancelled read cannot deliver content',async()=>{
 const controller=new AbortController();
 async function* changes(){}
 const frames=[];
 for await(const frame of openAuthorizedPortStream({gateway:{async resolveDemandProductPort(){controller.abort();return response}},context:{},request,changes:changes(),signal:controller.signal}))frames.push(frame);
 assert.deepEqual(frames,[]);
});
