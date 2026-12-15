import test from 'node:test';
import assert from 'node:assert/strict';
import {registerPortWorkspace} from './native-port-registration.mjs';
import {portResourceAddress} from './port-resource-address.mjs';
const address=portResourceAddress({demandId:'d1',productRef:{kind:'DataProduct',domainId:'sales',id:'p',version:'1',contentHash:'a'.repeat(64)},portId:'out',releaseHash:'b'.repeat(64)});
test('native port workspace has one scoped provider and reversible tab and body registrations',()=>{
 const effects=[],providers=[],types=[],slots=[];
 const ctx={effect(fn){effects.push(fn())},resources:{register(p){providers.push(p);return()=>providers.pop()}},sidebarRightTabs:{register(t){types.push(t);return()=>types.pop()}},slots:{inject(key,fn){assert.equal(key,'sidebar.right.pane.tab');return fn()},register(d,b){slots.push({d,b});return()=>slots.pop()}}};
 const Body=()=>null;
 registerPortWorkspace(ctx,{readAuthorized:async function*(){},Body});
 assert.equal(providers[0].protocol,'dataos-port');
 assert.equal(types[0].canOpen(address),true);
 assert.equal(types[0].canOpen('dsh-resource://dataos/asset/invalid'),false);
 assert.equal(types[0].id,slots[0].d.key);
 assert.equal(slots[0].b,Body);
 for(const dispose of effects.reverse())dispose();
 assert.equal(providers.length+types.length+slots.length,0);
});
test('missing trusted reader or body fails before registration',()=>{
 const ctx={effect(){throw Error('unexpected registration')}};
 assert.throws(()=>registerPortWorkspace(ctx,{Body:()=>null}),/MISSING_PORT_WORKSPACE_DEPENDENCY/);
});
