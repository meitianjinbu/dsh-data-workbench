import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPortGraph} from './port-graph.mjs';
test('only actual authorized declared binding becomes graph edges',()=>{
 const view={kind:'AUTHORIZED_PORT_VIEW',productRef:{id:'p',version:'1'},productName:'Product',port:{id:'out'},contractRef:{id:'c',version:'2'},authorized:false,dataAccessGranted:false};
 const graph=projectPortGraph(view);
 assert.equal(graph.nodes.length,3);assert.equal(graph.edges.length,2);
 assert.ok(graph.edges.every(e=>e.data.evidence==='DECLARED'));
 assert.equal(graph.nodes[2].data.label,'c · 2');
 assert.equal(projectPortGraph({...view,contractRef:null}).edges.length,0);
});
