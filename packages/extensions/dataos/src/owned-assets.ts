import type {OwnedAssetFrame,OwnedAssetItem,OwnedAssetPublication,OwnedAssetQuery,OwnedAssetRef} from './types.ts'

const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const text=(v:unknown,max=512):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const exact=(v:Record<string,unknown>,...keys:string[])=>Object.keys(v).length===keys.length&&keys.every(key=>Object.hasOwn(v,key))
export const ownedAssetBounds={domains:50,items:50,ports:30,schemas:30,fields:50,totalFields:200,text:512,purpose:1000} as const

export function decodeOwnedAssetRef(v:unknown):OwnedAssetRef|undefined{
 if(!object(v)||!exact(v,'kind','domainId','id','version','contentHash')||(v.kind!=='DataProduct'&&v.kind!=='DataContract')||!text(v.domainId)||!text(v.id)||!text(v.version)||!hash(v.contentHash))return
 return {kind:v.kind,domainId:v.domainId,id:v.id,version:v.version,contentHash:v.contentHash}
}
export function ownedAssetKey(ref:OwnedAssetRef):string{return JSON.stringify([ref.kind,ref.domainId,ref.id,ref.version,ref.contentHash])}
export function decodeOwnedAssetQuery(v:unknown):OwnedAssetQuery|undefined{
 if(!object(v))return
 if(v.scope==='domains'&&exact(v,'scope'))return {scope:'domains'}
 if(v.scope==='inventory'&&exact(v,'scope','domainId')&&text(v.domainId))return {scope:'inventory',domainId:v.domainId}
 if(v.scope==='revision'&&exact(v,'scope','ref')){
  const ref=decodeOwnedAssetRef(v.ref)
  if(ref)return {scope:'revision',ref}
 }
}
function publication(v:unknown,kind:OwnedAssetRef['kind']):OwnedAssetPublication|undefined{
 if(!object(v))return
 if(kind==='DataContract'){
  if(v.status==='NOT_APPLICABLE'&&exact(v,'status'))return {status:v.status}
  return
 }
 if(v.status==='NOT_PUBLISHED'&&exact(v,'status'))return {status:v.status}
 if(v.status==='PUBLISHED'&&exact(v,'status','releaseHash')&&hash(v.releaseHash))return {status:v.status,releaseHash:v.releaseHash}
}
function item(v:unknown,domainId:string):OwnedAssetItem|undefined{
 if(!object(v)||!exact(v,'ref','name','publication')||!text(v.name))return
 const ref=decodeOwnedAssetRef(v.ref)
 if(!ref||ref.domainId!==domainId)return
 const observed=publication(v.publication,ref.kind)
 if(!observed)return
 return {ref,name:v.name,publication:observed}
}
type Revision=Extract<OwnedAssetFrame,{scope:'revision'}>
function port(v:unknown):Revision['ports'][number]|undefined{
 if(!object(v)||!exact(v,'id','name','direction')||!text(v.id)||!text(v.name)||(v.direction!=='input'&&v.direction!=='output'))return
 return {id:v.id,name:v.name,direction:v.direction}
}
function schema(v:unknown):Revision['schemas'][number]|undefined{
 if(!object(v)||!exact(v,'name','fields','hasMore')||!text(v.name)||!Array.isArray(v.fields)||v.fields.length>ownedAssetBounds.fields||typeof v.hasMore!=='boolean')return
 const fields:Revision['schemas'][number]['fields']=[]
 const seen=new Set<string>()
 for(const raw of v.fields){
  if(!object(raw)||!exact(raw,'name','logicalType')||!text(raw.name)||!text(raw.logicalType)||seen.has(raw.name))return
  seen.add(raw.name)
  fields.push({name:raw.name,logicalType:raw.logicalType})
 }
 return {name:v.name,fields,hasMore:v.hasMore}
}
/** A decoded observation belongs only to its requested exact domain or revision. */
export function decodeOwnedAssetFrame(raw:unknown,query:OwnedAssetQuery):OwnedAssetFrame|undefined{
 if(!object(raw))return
 if(raw.status==='unavailable'&&exact(raw,'status'))return {status:'unavailable'}
 if(raw.status!=='available'||raw.scope!==query.scope||raw.authorized!==false||raw.dataAccessGranted!==false||typeof raw.hasMore!=='boolean')return
 const base={status:'available' as const,authorized:false as const,dataAccessGranted:false as const,hasMore:raw.hasMore}
 const baseKeys=['status','scope','authorized','dataAccessGranted','hasMore']
 if(query.scope==='domains'){
  if(!exact(raw,...baseKeys,'domains')||!Array.isArray(raw.domains)||!raw.domains.length||raw.domains.length>ownedAssetBounds.domains||!raw.domains.every(v=>text(v))||new Set(raw.domains).size!==raw.domains.length)return
  return {...base,scope:'domains',domains:raw.domains}
 }
 if(query.scope==='inventory'){
  if(!exact(raw,...baseKeys,'domainId','items')||raw.domainId!==query.domainId||!Array.isArray(raw.items)||raw.items.length>ownedAssetBounds.items)return
  const items:OwnedAssetItem[]=[],seen=new Set<string>()
  for(const v of raw.items){
   const decoded=item(v,query.domainId)
   if(!decoded)return
   const key=JSON.stringify([decoded.ref.kind,decoded.ref.id,decoded.ref.version])
   if(seen.has(key))return
   seen.add(key);items.push(decoded)
  }
  return {...base,scope:'inventory',domainId:query.domainId,items}
 }
 if(!exact(raw,...baseKeys,'ref','name','publication','apiVersion','ports','schemas',...(Object.hasOwn(raw,'purpose')?['purpose']:[])))return
 const ref=decodeOwnedAssetRef(raw.ref)
 if(!ref||ownedAssetKey(ref)!==ownedAssetKey(query.ref)||!text(raw.name)||typeof raw.apiVersion!=='string'||raw.apiVersion!==(ref.kind==='DataProduct'?'v1.1.0':'v3.2.0')||
  (Object.hasOwn(raw,'purpose')&&!text(raw.purpose,ownedAssetBounds.purpose))||!Array.isArray(raw.ports)||raw.ports.length>ownedAssetBounds.ports||!Array.isArray(raw.schemas)||raw.schemas.length>ownedAssetBounds.schemas)return
 const observed=publication(raw.publication,ref.kind)
 if(!observed||ref.kind==='DataContract'&&raw.ports.length||ref.kind==='DataProduct'&&raw.schemas.length)return
 const ports:Revision['ports']=[],schemas:Revision['schemas']=[]
 const portKeys=new Set<string>(),schemaKeys=new Set<string>()
 let fields=0
 for(const value of raw.ports){
  const decoded=port(value)
  if(!decoded)return
  const key=JSON.stringify([decoded.direction,decoded.id])
  if(portKeys.has(key))return
  portKeys.add(key);ports.push(decoded)
 }
 for(const value of raw.schemas){
  const decoded=schema(value)
  if(!decoded||schemaKeys.has(decoded.name))return
  fields+=decoded.fields.length
  if(fields>ownedAssetBounds.totalFields)return
  schemaKeys.add(decoded.name);schemas.push(decoded)
 }
 if(!raw.hasMore&&schemas.some(schema=>schema.hasMore))return
 return {...base,scope:'revision',ref,name:raw.name,publication:observed,apiVersion:raw.apiVersion,...(typeof raw.purpose==='string'?{purpose:raw.purpose}:{}),ports,schemas}
}
