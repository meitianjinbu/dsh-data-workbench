import type {AssignedWork,ContractCatalog,ContractCatalogItem} from './types.ts'
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const segment=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(v)
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
const label=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=512
export const contractCatalogLimit=40
export function catalogKey(item:ContractCatalogItem):string{
 const p=item.port
 return JSON.stringify([p.demandId,p.productRef.domainId,p.productRef.id,p.productRef.version,p.productRef.contentHash,p.portId,p.releaseHash,item.contractRef.id,item.contractRef.version,item.contractRef.contentHash])
}
/** Only exact, bounded, non-authorizing published metadata. No descriptions or data credentials. */
export function decodeContractCatalog(v:unknown,scope:Pick<AssignedWork,'demandId'|'projectId'>):ContractCatalog|undefined{
 if(!record(v)||v.projectId!==scope.projectId||v.demandId!==scope.demandId||v.authorized!==false)return undefined
 if(v.status==='unavailable')return {status:'unavailable',projectId:scope.projectId,demandId:scope.demandId,authorized:false}
 if(v.status!=='available'||typeof v.hasMore!=='boolean'||!Array.isArray(v.items)||v.items.length>contractCatalogLimit)return undefined
 const items:ContractCatalogItem[]=[],seen=new Set<string>()
 for(const item of v.items){
  if(!record(item)||!label(item.name)||!record(item.port)||!record(item.contractRef))return undefined
  const p=item.port, ref=p.productRef,c=item.contractRef
  if(p.demandId!==scope.demandId||!segment(p.demandId)||!segment(p.portId)||!hash(p.releaseHash)||!record(ref)||ref.kind!=='DataProduct'||!segment(ref.domainId)||!segment(ref.id)||!segment(ref.version)||!hash(ref.contentHash)||c.kind!=='DataContract'||!segment(c.id)||!segment(c.version)||!hash(c.contentHash))return undefined
  const row:ContractCatalogItem={name:item.name,port:{demandId:p.demandId,portId:p.portId,releaseHash:p.releaseHash,productRef:{kind:'DataProduct',domainId:ref.domainId,id:ref.id,version:ref.version,contentHash:ref.contentHash}},contractRef:{kind:'DataContract',id:c.id,version:c.version,contentHash:c.contentHash}}
  const key=catalogKey(row)
  if(seen.has(key))return undefined
  seen.add(key);items.push(row)
 }
 return {status:'available',projectId:scope.projectId,demandId:scope.demandId,items,hasMore:v.hasMore,authorized:false}
}
