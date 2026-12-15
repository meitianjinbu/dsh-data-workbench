import test from 'node:test';
import assert from 'node:assert/strict';
import {createPortResourceProvider} from './port-resource-provider.mjs';
import {portResourceAddress} from './port-resource-address.mjs';
import {nativeDocumentHash} from '../requirements/src/native-contracts.mjs';
const contract={kind:'DataContract',id:'c',version:'1'};
const query={demandId:'d1',productRef:{kind:'DataProduct',domainId:'sales',id:'p',version:'1',contentHash:'a'.repeat(64)},portId:'out',releaseHash:'b'.repeat(64)};
const view={kind:'AUTHORIZED_PORT_VIEW',productRef:query.productRef,releaseHash:query.releaseHash,port:{id:'out',description:'Output'},productName:'Product',contractRef:{kind:'DataContract',domainId:'sales',id:'c',version:'1',contentHash:nativeDocumentHash(contract)},contract,authorized:false,dataAccessGranted:false};
const signal=()=>new AbortController().signal;
async function collect(provider,address){const frames=[];for await(const frame of provider.open(address,{signal:signal()}))frames.push(frame);return frames;}
test('resource follows trusted reader and clears revoked content',async()=>{
 const provider=createPortResourceProvider(async function*(request){assert.deepEqual(request,query);yield {status:'available',view};yield {status:'unavailable'};});
 const frames=await collect(provider,portResourceAddress(query));
 assert.deepEqual(frames,[{ok:true,value:{status:'available',view}},{ok:true,value:{status:'unavailable'}}]);
});
test('wrong port, wrong hash, malformed addresses and ended streams fail closed',async()=>{
 for(const bad of [{...view,port:{id:'private'}},{...view,contract:{...contract,name:'tampered'}}]){
 const provider=createPortResourceProvider(async function*(){yield {status:'available',view:bad}});
 assert.deepEqual(await collect(provider,portResourceAddress(query)),[{ok:true,value:{status:'unavailable'}}]);
 }
 const provider=createPortResourceProvider(async function*(){yield {status:'available',view}});
 assert.deepEqual(await collect(provider,'bad'),[{ok:true,value:{status:'unavailable'}}]);
 assert.equal((await collect(provider,portResourceAddress(query))).at(-1).value.status,'unavailable');
});
