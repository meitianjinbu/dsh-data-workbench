import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveDraftPackages} from '../src/delivery-derivation.mjs';
const cases=[
 ['DATASET','CREATE','DEVELOPMENT','DEVELOPMENT_INPUT'],
 ['METRIC','REUSE','NONE',null],
 ['API','CREATE','DEVELOPMENT','DEVELOPMENT_INPUT'],
 ['PUSH_SERVICE','CREATE','DEVELOPMENT','DEVELOPMENT_INPUT'],
 ['BI_DASHBOARD','CREATE','DEVELOPMENT','DEVELOPMENT_INPUT'],
 ['APPLICATION_FEATURE','CREATE','DEVELOPMENT','DEVELOPMENT_INPUT'],
 ['DATA_EXPORT','CREATE','ONE_TIME','NON_DEVELOPMENT_WORK'],
 ['AGENT_CAPABILITY','CREATE','CONFIGURATION','NON_DEVELOPMENT_WORK']
];
for(const [type,action,workScope,kind] of cases){
 test('G09 delivery draft derivation '+type,()=>{
  const specification={name:type};
  const input={id:'only',type,action,workScope,specification};
  const expected=kind?[{componentId:'only',type,workScope,kind,specification:{name:type},authorized:false}]:[];
  assert.deepEqual(deriveDraftPackages([input]),expected);
 });
}
test('T13 T16 T17 T18 T22 derive only actual work, not the type of consumed data',()=>{
 const c=(id,type,action,workScope)=>({id,type,action,workScope,specification:{name:id}});
 const reused=c('dataset','DATASET','REUSE','NONE');
 const bi=c('bi','BI_DASHBOARD','CREATE','DEVELOPMENT');
 const app=c('app','APPLICATION_FEATURE','CREATE','DEVELOPMENT');
 const data=c('new-data','DATASET','CREATE','DEVELOPMENT');
 assert.deepEqual(deriveDraftPackages([reused]),[]);
 assert.deepEqual(deriveDraftPackages([reused,bi]).map(x=>x.componentId),['bi']);
 assert.deepEqual(deriveDraftPackages([reused,app]).map(x=>x.componentId),['app']);
 assert.deepEqual(deriveDraftPackages([data,bi]).map(x=>x.componentId),['new-data','bi']);
});
test('T10 G09 malformed and contradictory delivery inputs do not produce draft packages',()=>{
 const valid={id:'x',type:'DATASET',action:'CREATE',workScope:'DEVELOPMENT',specification:{name:'x'}};
 for(const input of [[],[valid,valid],[{...valid,type:'UNKNOWN'}],[{...valid,action:'REUSE'}],[{...valid,workScope:'NONE'}],[{...valid,specification:null}]])assert.throws(()=>deriveDraftPackages(input));
});
