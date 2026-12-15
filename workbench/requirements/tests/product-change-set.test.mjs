import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateProductChangeSet} from '../src/product-change-set.mjs';
const {cases}=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8'));
const dataset=structuredClone(cases[0].component),metric=structuredClone(cases[1].component);
const ref=(id,version)=>({kind:'DataProduct',domainId:'sales',id,version,contentHash:'a'.repeat(64)});
const old=ref('existing','1.0.0'),next=ref('existing','2.0.0'),created=ref('new','1.0.0');
const binding=c=>({componentId:c.id,componentRevision:c.revision,portId:'monthly',consumptionRefs:c.consumptionRefs});
const reuse={action:'REUSE',baseProductRef:old,baseReleaseHash:'b'.repeat(64),targetProductRef:old,bindings:[binding(metric)]};
const create={action:'CREATE',baseProductRef:null,baseReleaseHash:null,targetProductRef:created,bindings:[binding(dataset)]};
const plan={version:1,changes:[reuse,create]};
test('N03 multiple products have distinct exact refs and component consumption bindings',()=>{
 assert.deepEqual(validateProductChangeSet(plan,[dataset,metric]),plan);
 const extend={...create,action:'EXTEND',baseProductRef:old,baseReleaseHash:reuse.baseReleaseHash,targetProductRef:next,bindings:[binding({...dataset,action:'EXTEND'})]};
 assert.deepEqual(validateProductChangeSet({version:1,changes:[extend]},[{...dataset,action:'EXTEND'}]),{version:1,changes:[extend]});
});
test('N01 product reuse may serve newly built BI but never a new data producer',()=>{
 const bi=structuredClone(cases.find(x=>x.component.type==='BI_DASHBOARD').component);
 const request={version:1,changes:[{...reuse,bindings:[binding(metric),binding(bi)]}]};
 assert.deepEqual(validateProductChangeSet(request,[metric,bi]),request);
 assert.throws(()=>validateProductChangeSet({version:1,changes:[{...reuse,bindings:[binding(dataset)]}]},[dataset]));
});
test('N02 rejects changed reuse refs, in-place mutation, duplicate products, missing bindings and forged component revision',()=>{
 for(const bad of [
  {...plan,changes:[{...reuse,targetProductRef:next},create]},
  {...plan,changes:[reuse,{...create,targetProductRef:old}]},
  {...plan,changes:[reuse]},
  {...plan,changes:[reuse,{...create,bindings:[{...binding(dataset),componentRevision:9}]}]},
  {...plan,changes:[reuse,{...create,bindings:[{...binding(dataset),consumptionRefs:['absent']}]}]},
  {...plan,changes:[reuse,{...create,authorized:true}]}
 ])assert.throws(()=>validateProductChangeSet(bad,[dataset,metric]));
 const changed={...dataset,action:'EXTEND'};
 assert.throws(()=>validateProductChangeSet({version:1,changes:[{...create,action:'EXTEND',baseProductRef:old,baseReleaseHash:reuse.baseReleaseHash,targetProductRef:{...old,contentHash:'c'.repeat(64)},bindings:[binding(changed)]}]},[changed]));
});
