import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareNativeRevision} from '../src/native-contracts.mjs';
import {resolveProductPorts} from '../src/native-port-resolution.mjs';
const contract=(id,version,domain)=>prepareNativeRevision({apiVersion:'v3.2.0',kind:'DataContract',id,version,domain},'a',domain);
const upstream=contract('contracts','2.1.0','crm'),output=contract('renewal','1.0.0','sales');
const product=prepareNativeRevision({apiVersion:'v1.1.0',kind:'DataProduct',id:'sales-renewal',version:'1.0.0',domain:'sales',inputPorts:[{id:'source',name:'contracts',contractId:'contracts',version:'2.1.0'}],outputPorts:[{id:'monthly',name:'monthly',contractId:'renewal',version:'1.0.0',inputContracts:[{id:'contracts',version:'2.1.0'}]}]},'a','sales');
const read=(id,version)=>[upstream,output].find(x=>x.ref.id===id&&x.ref.version===version);
test('N05 resolves independent input/output contract references including cross-domain source and exact hashes',()=>{
 const result=resolveProductPorts(product,'a',read);
 assert.deepEqual(result,{productRef:product.ref,inputPorts:[{portId:'source',contractRef:upstream.ref}],outputPorts:[{portId:'monthly',contractRef:output.ref,inputContractRefs:[upstream.ref]}]});
});
test('N05 refuses missing versions, undeclared dependencies, dangling contract or forged reader result',()=>{
 const mutate=fn=>{const doc=structuredClone(product.document);fn(doc);return prepareNativeRevision(doc,'a','sales')};
 for(const candidate of [
  mutate(d=>delete d.outputPorts[0].version),
  mutate(d=>d.inputPorts[0].version='9.0.0'),
  mutate(d=>d.outputPorts[0].inputContracts=[{id:'renewal',version:'1.0.0'}]),
  mutate(d=>d.outputPorts.push({...d.outputPorts[0]}))
 ])assert.throws(()=>resolveProductPorts(candidate,'a',read));
 assert.throws(()=>resolveProductPorts(product,'a',()=>null));
 assert.throws(()=>resolveProductPorts(product,'a',(id,version)=>{const r=structuredClone(read(id,version));r.ref.contentHash='0'.repeat(64);return r}));
});
