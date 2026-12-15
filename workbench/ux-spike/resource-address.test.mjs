import test from 'node:test';
import assert from 'node:assert/strict';
import {resourceAddress,parseResourceAddress,professionalTabDefinition} from './resource-address.mjs';
const ref={tenant:'tenant-a',project:'project-01',kind:'contract',id:'customer-risk',version:'1.2.0'};
test('stable canonical identity',()=>{const a=resourceAddress(ref);assert.deepEqual(parseResourceAddress(a),ref);assert.equal(resourceAddress({...ref,field:'risk_score'}),a);});
test('tenant project kind and version are distinct',()=>{for(const [key,value] of [['tenant','tenant-b'],['project','project-02'],['kind','product'],['version','2.0.0']])assert.notEqual(resourceAddress({...ref,[key]:value}),resourceAddress(ref));});
test('reject noncanonical or unsafe paths',()=>{for(const suffix of ['/','?field=x','#x','/../x','%2F'])assert.equal(parseResourceAddress(resourceAddress(ref)+suffix),undefined);for(const id of ['..','a/b','a%2Fb','','a b'])assert.throws(()=>resourceAddress({...ref,id}));});
test('professional definitions route only own kind',()=>{const a=resourceAddress(ref);const c=professionalTabDefinition('contract');const p=professionalTabDefinition('product');assert.equal(c.canOpen(a),true);assert.equal(p.canOpen(a),false);assert.equal(c.title(a),'customer-risk · 1.2.0');assert.equal(c.canOpen('https://example.org'),false);});
