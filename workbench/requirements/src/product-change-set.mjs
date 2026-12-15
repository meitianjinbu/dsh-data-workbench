import {nativeDocumentHash} from './native-contracts.mjs'
import {deriveDraftPackages,isV11Component} from './delivery-derivation.mjs'
const text=x=>typeof x==='string'&&x.trim().length>0
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const keys=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(v=>Object.hasOwn(x,v))
const fail=()=>{throw Error('INVALID_PRODUCT_CHANGE_SET')}
const ref=x=>keys(x,['kind','domainId','id','version','contentHash'])&&x.kind==='DataProduct'&&[x.domainId,x.id,x.version].every(text)&&hash(x.contentHash)
const same=(a,b)=>nativeDocumentHash(a)===nativeDocumentHash(b)
const producer=c=>['DATASET','METRIC','API','PUSH_SERVICE'].includes(c.type)&&['DATA','SERVICE'].includes(c.workScope)
const data=c=>['DATASET','METRIC'].includes(c.type)
// Shape and plan consistency only. A trusted registry must resolve every reference,
// prove current publication/ownership, and bind exact port contracts before baseline.
export function validateProductChangeSet(plan,components){
 if(!keys(plan,['version','changes'])||plan.version!==1||!Array.isArray(plan.changes)||!plan.changes.length||!Array.isArray(components)||!components.every(isV11Component))fail()
 deriveDraftPackages(components)
 const byId=new Map(components.map(c=>[c.id,c])),products=new Set(),bindings=new Set(),covered=new Map()
 for(const change of plan.changes){
  if(!keys(change,['action','baseProductRef','baseReleaseHash','targetProductRef','bindings'])||!['REUSE','CREATE','EXTEND'].includes(change.action)||!ref(change.targetProductRef)||!Array.isArray(change.bindings)||!change.bindings.length)fail()
  const {action,baseProductRef:base,baseReleaseHash:release,targetProductRef:target}=change
  if(products.has(target.id))fail()
  products.add(target.id)
  if(action==='CREATE'){
   if(base!==null||release!==null)fail()
  }else{
   if(!ref(base)||!hash(release)||base.id!==target.id||base.domainId!==target.domainId)fail()
   if(action==='REUSE'&&!same(base,target))fail()
   if(action==='EXTEND'&&base.version===target.version)fail()
  }
  let producers=0
  for(const b of change.bindings){
   if(!keys(b,['componentId','componentRevision','portId','consumptionRefs'])||!text(b.portId)||!Array.isArray(b.consumptionRefs)||!b.consumptionRefs.length)fail()
   const c=byId.get(b.componentId)
   if(!c||c.revision!==b.componentRevision||new Set(b.consumptionRefs).size!==b.consumptionRefs.length||!b.consumptionRefs.every(v=>c.consumptionRefs.includes(v)))fail()
   const k=JSON.stringify([target.id,b.portId,c.id])
   if(bindings.has(k))fail()
   bindings.add(k)
   if(!covered.has(c.id))covered.set(c.id,new Set())
   for(const id of b.consumptionRefs)covered.get(c.id).add(id)
   if(producer(c)){
    if(action==='REUSE'||c.action!==action)fail()
    producers++
   }
   if(data(c)&&c.action==='REUSE'&&action!=='REUSE')fail()
  }
  if(action!=='REUSE'&&producers===0)fail()
 }
 for(const c of components)if((data(c)||producer(c)||covered.has(c.id))&&!c.consumptionRefs.every(id=>covered.get(c.id)?.has(id)))fail()
 return structuredClone(plan)
}
