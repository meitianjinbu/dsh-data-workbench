import {createHash} from 'node:crypto';
import {isV11Component} from './delivery-derivation.mjs';
import {validateStandardInstance} from './standard-validation.mjs';
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const fail=()=>{throw Error('INVALID_NATIVE_CONTRACTS')};
function canonical(x){
 if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
 if(record(x))return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
 if(x===null||typeof x==='string'||typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x)))return JSON.stringify(x);
 return fail();
}
export const nativeDocumentHash=x=>createHash('sha256').update(canonical(x)).digest('hex');
const identity=x=>JSON.stringify([x.id,x.version]);
const exactKeys=(x,keys)=>record(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
function document(x,kind,apiVersion){
 if(!record(x)||x.kind!==kind||x.apiVersion!==apiVersion||!text(x.id)||!text(x.version))fail();
 if(!validateStandardInstance(kind==='DataContract'?'ODCS':'ODPS',x).valid)fail();
 nativeDocumentHash(x);
}
// Pinned official structural schema plus reference integrity. Neither proves business sufficiency or authority.
export function validateNativeContracts(envelope,components,tenantId){
 if(!exactKeys(envelope,['version','product','contracts','bindings'])||envelope.version!==1||!Array.isArray(envelope.contracts)||!Array.isArray(envelope.bindings)||!Array.isArray(components)||!components.length||!components.every(isV11Component))fail();
 const {product,contracts,bindings}=envelope;
 document(product,'DataProduct','v1.1.0');
 if(product.tenant!==undefined&&product.tenant!==tenantId)fail();
 const docs=new Map(),ports=new Map(),bound=new Set(),ids=new Set();
 for(const contract of contracts){
  document(contract,'DataContract','v3.2.0');
  if(contract.tenant!==undefined&&contract.tenant!==tenantId)fail();
  if(docs.has(identity(contract)))fail();
  docs.set(identity(contract),contract);
 }
 if(!Array.isArray(product.outputPorts))fail();
 for(const port of product.outputPorts){
  if(!record(port)||!text(port.id)||!text(port.name)||ports.has(port.id))fail();
  ports.set(port.id,port);
 }
 const byComponent=new Map(components.map(c=>[c.id,c]));
 const portBindings=new Map();
 for(const b of bindings){
  if(!exactKeys(b,['componentId','componentRevision','portId','productId','productVersion','productHash','contractId','contractVersion','contractHash']))fail();
  const c=byComponent.get(b.componentId),port=ports.get(b.portId),contract=docs.get(JSON.stringify([b.contractId,b.contractVersion]));
  if(!c||c.revision!==b.componentRevision||!port||!contract||port.contractId!==contract.id||port.deprecated===true||b.productId!==product.id||b.productVersion!==product.version||b.productHash!==nativeDocumentHash(product)||b.contractHash!==nativeDocumentHash(contract))fail();
  if(port.version!==undefined&&port.version!==contract.version)fail();
  const contractIdentity=JSON.stringify([b.contractId,b.contractVersion,b.contractHash]);
  if(portBindings.has(b.portId)&&portBindings.get(b.portId)!==contractIdentity)fail();
  portBindings.set(b.portId,contractIdentity);
  const key=JSON.stringify([b.componentId,b.portId,b.contractId,b.contractVersion]);
  if(ids.has(key))fail();
  ids.add(key);bound.add(c.id);
 }
 for(const c of components)if(['DATASET','METRIC'].includes(c.type)&&!bound.has(c.id))fail();
 return structuredClone(envelope);
}
