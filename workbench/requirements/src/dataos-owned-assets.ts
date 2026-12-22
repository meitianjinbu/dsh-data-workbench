import type {OwnedAssetFrame,OwnedAssetQuery,OwnedAssetRef} from '../../../packages/extensions/dataos/src/types.ts'
import {decodeOwnedAssetFrame,decodeOwnedAssetQuery,decodeOwnedAssetRef,ownedAssetBounds,ownedAssetKey} from '../../../packages/extensions/dataos/src/owned-assets.ts'
import type {DataOSAuthority} from './dataos-authority.ts'
import type {HostReviewGateway,OwnedNativeRevision} from './domain-gateway.ts'
import {nativeDocumentHash} from './native-contracts.mjs'

const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const text=(v:unknown,max:number=ownedAssetBounds.text):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max
const unavailable:OwnedAssetFrame={status:'unavailable'}
const base={status:'available' as const,authorized:false as const,dataAccessGranted:false as const}
type Revision=Extract<OwnedAssetFrame,{scope:'revision'}>

/** Only declared display metadata crosses the domain-owned asset presentation boundary.
 * Credentials, endpoints, data samples, SQL, rule implementations and raw documents remain in Host. */
function revisionMetadata(value:OwnedNativeRevision,request:OwnedAssetRef,tenantId:string):Revision|undefined{
 const ref=decodeOwnedAssetRef(value.revision.ref),doc=value.revision.document
 if(value.authorized!==false||value.dataAccessGranted!==false||value.revision.authorized!==false||value.revision.status!=='CANDIDATE'||!ref||ownedAssetKey(ref)!==ownedAssetKey(request)||!object(doc)||
  doc.kind!==ref.kind||doc.id!==ref.id||doc.version!==ref.version||
  typeof doc.apiVersion!=='string'||doc.apiVersion!==(ref.kind==='DataProduct'?'v1.1.0':'v3.2.0')||doc.domain!==undefined&&doc.domain!==ref.domainId||doc.tenant!==undefined&&doc.tenant!==tenantId||nativeDocumentHash(doc)!==ref.contentHash)return
 const rawPurpose=object(doc.description)?doc.description.purpose:undefined
 const ports:Revision['ports']=[],schemas:Revision['schemas']=[]
 let hasMore=false,fieldsLeft:number=ownedAssetBounds.totalFields
 if(ref.kind==='DataProduct'){
  const keys=new Set<string>()
  for(const direction of ['input','output'] as const){
   const source=doc[direction==='input'?'inputPorts':'outputPorts']
   if(!Array.isArray(source))continue
   const left=ownedAssetBounds.ports-ports.length
   if(source.length>left)hasMore=true
   for(const row of source.slice(0,left)){
    if(!object(row)||!text(row.id)||keys.has(direction+':'+row.id)){hasMore=true;continue}
    const key=direction+':'+row.id
    keys.add(key)
    const name=text(row.name)?row.name:row.id
    if(row.name!==undefined&&name!==row.name)hasMore=true
    ports.push({id:row.id,name,direction})
   }
  }
 }else{
  const schemaKeys=new Set<string>(),source=Array.isArray(doc.schema)?doc.schema:[]
  if(source.length>ownedAssetBounds.schemas)hasMore=true
  for(const row of source.slice(0,ownedAssetBounds.schemas)){
   if(!object(row)||!text(row.name)||schemaKeys.has(row.name)){hasMore=true;continue}
   schemaKeys.add(row.name)
   const properties=Array.isArray(row.properties)?row.properties:[],fields:Revision['schemas'][number]['fields']=[]
   const allowance=Math.min(ownedAssetBounds.fields,fieldsLeft),keys=new Set<string>()
   let schemaHasMore=properties.length>allowance
   for(const property of properties.slice(0,allowance)){
    if(!object(property)||!text(property.name)||!text(property.logicalType)||keys.has(property.name)){schemaHasMore=true;continue}
    keys.add(property.name);fields.push({name:property.name,logicalType:property.logicalType})
   }
   fieldsLeft-=fields.length
   hasMore||=schemaHasMore
   schemas.push({name:row.name,fields,hasMore:schemaHasMore})
  }
 }
 const purpose=text(rawPurpose,ownedAssetBounds.purpose)?rawPurpose:undefined
 if(rawPurpose!==undefined&&!purpose)hasMore=true
 const name=text(doc.name)?doc.name:ref.id
 if(doc.name!==undefined&&name!==doc.name)hasMore=true
 return {...base,scope:'revision',ref,name,publication:value.publication,apiVersion:doc.apiVersion,...(purpose?{purpose}:{}),ports,schemas,hasMore}
}

/** Read only from the supplied Host gateway; the current lease owns every domain selector. */
export async function readOwnedAssetFrame(authority:DataOSAuthority<HostReviewGateway>,context:object,input:OwnedAssetQuery,signal:AbortSignal):Promise<OwnedAssetFrame>{
 try{
  const query=decodeOwnedAssetQuery(input),gateway=authority.gateway
  signal.throwIfAborted()
  const principal=authority.principalForContext(context)
  if(!query||!principal?.roles.includes('DATA_OWNER')||!principal.domainIds?.length||!gateway.listOwnedNativeRevisions||!gateway.readOwnedNativeRevision)return unavailable
  const domains=[...new Set(principal.domainIds)].sort()
  if(!domains.every(id=>text(id)))return unavailable
  let raw:unknown
  if(query.scope==='domains'){
   raw={...base,scope:'domains',domains:domains.slice(0,ownedAssetBounds.domains),hasMore:domains.length>ownedAssetBounds.domains}
  }else if(query.scope==='inventory'){
   if(!domains.includes(query.domainId))return unavailable
   const inventory=await gateway.listOwnedNativeRevisions(context,{domainId:query.domainId,limit:ownedAssetBounds.items})
   raw={...inventory,scope:'inventory'}
  }else{
   if(!domains.includes(query.ref.domainId))return unavailable
   const revision=await gateway.readOwnedNativeRevision(context,query.ref)
   raw=revisionMetadata(revision,query.ref,principal.tenantId)
  }
  signal.throwIfAborted()
  if(authority.principalForContext(context)!==principal)return unavailable
  return decodeOwnedAssetFrame(raw,query)??unavailable
 }catch{return unavailable}
}
