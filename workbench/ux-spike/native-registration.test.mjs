import test from 'node:test';
import assert from 'node:assert/strict';
import {registerProfessionalWorkspace} from './native-registration.mjs';
import {nativeDocumentHash} from '../requirements/src/native-contracts.mjs';
import {assetAddress} from './asset-address.mjs';
const doc={kind:'DataContract',id:'risk',version:'1'};
const hash=nativeDocumentHash(doc);
const address=assetAddress({tenant:'t',domain:'d',kind:'contract',id:'risk',version:'1',contentHash:hash});
function harness(reader){
 const effects=[],types=[],slots=[];let provider;
 const ctx={effect(fn){effects.push(fn());},resources:{register(p){provider=p;return()=>{provider=undefined;};}},sidebarRightTabs:{register(d){types.push(d);return()=>types.splice(types.indexOf(d),1);}},slots:{inject(_key,fn){return fn();},register(d,body){const item={d,body};slots.push(item);return()=>slots.splice(slots.indexOf(item),1);}}};
 registerProfessionalWorkspace(ctx,{readAuthorized:reader,ProductBody:()=>null,ContractBody:()=>null});
 return {provider,types,slots,dispose(){for(const f of effects.reverse())f();}};
}
async function collect(provider,a,signal=new AbortController().signal){const frames=[];for await(const f of provider.open(a,{signal}))frames.push(f);return frames;}
test('two professional types and seats are registered and disposed',()=>{
 const h=harness(async function*(){});
 assert.equal(h.types.length,2);assert.equal(h.slots.length,2);
 assert.deepEqual(h.types.map(x=>x.id),h.slots.map(x=>x.d.key));h.dispose();
 assert.equal(h.types.length,0);assert.equal(h.slots.length,0);
});
test('revocation replaces previously authorized data',async()=>{
 const h=harness(async function*(){yield {status:'authorized',document:doc,contentHash:hash};yield {status:'revoked'};});
 const frames=await collect(h.provider,address);
 assert.deepEqual(frames[0].value.document,doc);
 assert.deepEqual(frames[1],{ok:true,value:{status:'unavailable'}});h.dispose();
});
test('invalid references and mismatched frames expose no document',async()=>{
 let calls=0;const h=harness(async function*(){calls++;yield {status:'authorized',document:{...doc,version:'2'},contentHash:hash};});
 assert.deepEqual(await collect(h.provider,'invalid'),[{ok:true,value:{status:'unavailable'}}]);assert.equal(calls,0);
 assert.deepEqual(await collect(h.provider,address),[{ok:true,value:{status:'unavailable'}}]);h.dispose();
});
test('aborted subscription yields no further data',async()=>{
 const c=new AbortController();const h=harness(async function*(){c.abort();yield {status:'authorized',document:doc,contentHash:hash};});
 assert.deepEqual(await collect(h.provider,address,c.signal),[]);h.dispose();
});

test('claimed hash cannot mask modified content',async()=>{
 const h=harness(async function*(){yield {status:'authorized',document:{...doc,name:'tampered'},contentHash:hash};});
 assert.deepEqual(await collect(h.provider,address),[{ok:true,value:{status:'unavailable'}}]);h.dispose();
});
test('authorized stream snapshots are detached from later host mutation',async()=>{
 const mutable={...doc};
 const h=harness(async function*(){yield {status:'authorized',document:mutable,contentHash:hash};mutable.name='later';yield {status:'revoked'};});
 const frames=await collect(h.provider,address);
 assert.deepEqual(frames[0].value.document,doc);h.dispose();
});
