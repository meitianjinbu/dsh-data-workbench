import {prepareNativeRevision,nativeDocumentHash} from './native-contracts.mjs'
const text=x=>typeof x==='string'&&x.trim().length>0
const fail=()=>{throw Error('NATIVE_PORT_REFERENCE_UNRESOLVED')}
const key=(id,version)=>JSON.stringify([id,version])
function checked(record,tenantId,kind){
 if(!record?.ref||record.ref.kind!==kind||!text(record.ref.domainId))fail()
 const expected=prepareNativeRevision(record.document,tenantId,record.ref.domainId)
 if(nativeDocumentHash(expected.ref)!==nativeDocumentHash(record.ref))fail()
 return expected
}
// Reader must enforce tenant/domain access. This function checks document integrity,
// not permission or publication state. Explicit upstream dependencies only.
export function resolveProductPorts(record,tenantId,read){
 const product=checked(record,tenantId,'DataProduct')
 const {inputPorts=[],outputPorts=[]}=product.document
 if(!Array.isArray(inputPorts)||!Array.isArray(outputPorts)||typeof read!=='function')fail()
 const seen=new Set(),inputs=new Map()
 function resolve(id,version){
  if(!text(id)||!text(version))fail()
  const found=checked(read(id,version),tenantId,'DataContract')
  if(found.ref.id!==id||found.ref.version!==version)fail()
  return found.ref
 }
 function port(p){
  if(!text(p?.id)||!text(p.name)||seen.has(p.id))fail()
  seen.add(p.id)
  return {portId:p.id,contractRef:resolve(p.contractId,p.version)}
 }
 const resolvedInputs=inputPorts.map(p=>{
  const item=port(p)
  if(p.deprecated!==true)inputs.set(key(item.contractRef.id,item.contractRef.version),item.contractRef)
  return item
 })
 const resolvedOutputs=outputPorts.map(p=>{
  const item=port(p),dependencies=[],used=new Set()
  for(const dep of p.inputContracts??[]){
   const k=key(dep.id,dep.version)
   if(!inputs.has(k)||used.has(k)||k===key(item.contractRef.id,item.contractRef.version))fail()
   used.add(k);dependencies.push(inputs.get(k))
  }
  return {...item,inputContractRefs:dependencies}
 })
 if(!outputPorts.some(p=>p.deprecated!==true))fail()
 return {productRef:product.ref,inputPorts:resolvedInputs,outputPorts:resolvedOutputs}
}
