import test from 'node:test';
import assert from 'node:assert/strict';
import {affectedComponents,unreadyDependencies} from '../src/component-impact.mjs';
const graph=[{id:'data-A',dependsOn:[]},{id:'data-B',dependsOn:[]},{id:'bi-A',dependsOn:['data-A']},{id:'bi-B',dependsOn:['data-B']},{id:'agent-A',dependsOn:['bi-A']}];
test('T25 changed upstream invalidates only transitive consumers',()=>{
 assert.deepEqual(affectedComponents(graph,['data-A']),['data-A','bi-A','agent-A']);
 assert.deepEqual(affectedComponents(graph,['bi-A']),['bi-A','agent-A']);
 assert.deepEqual(affectedComponents(graph,['data-B']),['data-B','bi-B']);
 assert.deepEqual(affectedComponents(graph,['bi-A','data-A']),['data-A','bi-A','agent-A']);
});
test('T25 rejects unknown seeds and malformed graph',()=>{
 assert.throws(()=>affectedComponents(graph,['absent']),/INVALID_IMPACT/);
 assert.throws(()=>affectedComponents([{id:'x',dependsOn:['missing']}],['x']),/DANGLING_DEPENDENCY/);
 assert.throws(()=>affectedComponents([{id:'x',dependsOn:['y']},{id:'y',dependsOn:['x']}],['x']),/CYCLIC_DEPENDENCY/);
});
test('T18 dependency readiness cannot be inferred from unrelated handoff or invalidated component',()=>{
 assert.deepEqual(unreadyDependencies(graph,'bi-A',[]),['data-A']);
 assert.deepEqual(unreadyDependencies(graph,'bi-A',[{componentId:'data-B',status:'HANDED_OFF'}]),['data-A']);
 assert.deepEqual(unreadyDependencies(graph,'bi-A',[{componentId:'data-A',status:'INVALIDATED'}]),['data-A']);
 assert.deepEqual(unreadyDependencies(graph,'bi-A',[{componentId:'data-A',status:'HANDED_OFF'}]),[]);
});
test('legacy components without graph are independent, not invented dependencies',()=>{
 assert.deepEqual(affectedComponents([{id:'a'},{id:'b'}],['a']),['a']);
});
