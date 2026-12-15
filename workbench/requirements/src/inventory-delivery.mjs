import {writeFileSync,readFileSync,realpathSync,statSync} from 'node:fs'
import {isAbsolute,join} from 'node:path'
import {nativeDocumentHash as hash} from './native-contracts.mjs'
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=128
const fail=code=>{throw Object.assign(Error(code),{code})}
const compare=(a,b)=>a<b?-1:a>b?1:0
const sorted=rows=>rows.sort((a,b)=>compare(a.sku,b.sku)||compare(a.warehouse??'',b.warehouse??''))
/** Concrete local inventory implementation. Integer units only; posted movement
 * aggregation at SKU/warehouse grain. Not a general inventory accounting engine. */
export function buildInventoryDataset(movements){
 if(!Array.isArray(movements)||movements.length>20000)fail('INVALID_INVENTORY')
 const ids=new Set(),groups=new Map()
 for(const m of movements){
  if(!text(m?.eventId)||!text(m.sku)||!text(m.warehouse)||!Number.isSafeInteger(m.quantity)||!['POSTED','CANCELLED'].includes(m.status))fail('INVALID_MOVEMENT')
  if(ids.has(m.eventId))fail('DUPLICATE_EVENT')
  ids.add(m.eventId)
  if(m.status!=='POSTED')continue
  const k=JSON.stringify([m.sku,m.warehouse]),quantity=(groups.get(k)?.quantity??0)+m.quantity
  if(!Number.isSafeInteger(quantity))fail('INVENTORY_OVERFLOW')
  groups.set(k,{sku:m.sku,warehouse:m.warehouse,quantity})
 }
 return sorted([...groups.values()])
}
export function buildInventoryDashboard(dataset,{warehouse}={}){
 if(!text(warehouse)||!Array.isArray(dataset)||dataset.length>20000)fail('INVALID_INVENTORY')
 const keys=new Set(),rows=[]
 for(const row of dataset){
  if(!text(row?.sku)||!text(row.warehouse)||!Number.isSafeInteger(row.quantity))fail('INVALID_INVENTORY_ROW')
  const k=JSON.stringify([row.sku,row.warehouse])
  if(keys.has(k))fail('DUPLICATE_ROW_KEY')
  keys.add(k)
  if(row.warehouse===warehouse)rows.push({sku:row.sku,quantity:row.quantity})
 }
 return sorted(rows)
}
/** Host-owned immutable local artifact. No model-selected file paths, no
 * overwrite; a repeated publication must match exactly. */
export function publishInventoryArtifact({root,scope,componentId,rows}){
 if(!isAbsolute(root)||!text(componentId)||!scope||!['tenantId','projectId','demandId','agreementHash'].every(k=>text(scope[k]))||!Array.isArray(rows)||rows.length>20000)fail('INVALID_ARTIFACT')
 const document={scope:{tenantId:scope.tenantId,projectId:scope.projectId,demandId:scope.demandId,agreementHash:scope.agreementHash},componentId,rows}
 const contentHash=hash(document),path=contentHash+'.json',target=join(realpathSync(root),path),serialized=JSON.stringify(document)
 if(Buffer.byteLength(serialized)>8*1024*1024)fail('ARTIFACT_TOO_LARGE')
 try{writeFileSync(target,serialized,{flag:'wx',mode:0o600})}catch(error){if(error.code!=='EEXIST')throw error;readInventoryArtifact(root,{path,contentHash})}
 return {path,contentHash}
}
export function readInventoryArtifact(root,ref){
 if(!isAbsolute(root)||!/^[a-f0-9]{64}$/.test(ref?.contentHash??'')||ref.path!==ref.contentHash+'.json')fail('INVALID_ARTIFACT')
 const target=join(realpathSync(root),ref.path)
 if(realpathSync(target)!==target||!statSync(target).isFile()||statSync(target).size>8*1024*1024)fail('INVALID_ARTIFACT')
 const document=JSON.parse(readFileSync(target,'utf8'))
 if(hash(document)!==ref.contentHash||!Array.isArray(document.rows))fail('ARTIFACT_HASH_MISMATCH')
 return document.rows
}
