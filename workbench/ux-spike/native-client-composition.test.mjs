import test from 'node:test';
import assert from 'node:assert/strict';
import {mountDataOSWorkspace} from './native-client-composition.mjs';
import {assetAddress} from './asset-address.mjs';
import {nativeDocumentHash} from '../requirements/src/native-contracts.mjs';
const document={kind:'DataContract',id:'risk',version:'1'};
const hash=nativeDocumentHash(document);
const address=assetAddress({tenant:'tenant-a',domain:'sales',kind:'contract',id:'risk',version:'1',contentHash:hash});
function harness(reader){
 const effects=[],types=[],slots=[];let provider;
 const ctx={effect(fn){effects.push(fn());},resources:{register(p){provider=p;return()=>{provider=undefined;};}},sidebarRightTabs:{register(d){types.push(d);return()=>types.splice(types.indexOf(d),1);}},slots:{inject(_key,fn){return fn();},register(d,b){slots.push({d,b});return()=>slots.pop();}}};
 const Body=()=>null;
 return {ctx,types,slots,Body,reader,get provider(){return provider;},dispose(){for(const dispose of effects.reverse())dispose();}};
}
test('composition refuses absent trusted reader before registering effects',()=>{
 const h=harness();
 assert.throws(()=>mountDataOSWorkspace(h.ctx,{Body:h.Body}),/MISSING_AUTHORIZED_READER/);
 assert.equal(h.types.length,0);assert.equal(h.provider,undefined);
});
test('composition registers one provider and both native resource seats',async()=>{
 let requested;
 const h=harness(async function*(ref,{signal}){requested={ref,signal};yield {status:'authorized',document,contentHash:hash};yield {status:'revoked'};});
 mountDataOSWorkspace(h.ctx,{Body:h.Body,readAuthorized:h.reader});
 assert.equal(h.types.length,2);assert.equal(h.slots.length,2);
 const signal=new AbortController().signal;
 const stream=h.provider.open(address,{signal});
 assert.equal((await stream.next()).value.value.status,'available');
 assert.equal(requested.ref.tenant,'tenant-a');assert.equal(requested.signal,signal);
 assert.deepEqual((await stream.next()).value,{ok:true,value:{status:'unavailable'}});
 h.dispose();assert.equal(h.provider,undefined);assert.equal(h.types.length,0);
});
test('composition rejects non-DSH service context before registering resources',()=>{
 const h=harness(async function*(){});
 assert.throws(()=>mountDataOSWorkspace({...h.ctx,slots:undefined},{Body:h.Body,readAuthorized:h.reader}),/MISSING_NATIVE_SERVICES/);
 assert.equal(h.provider,undefined);
});
