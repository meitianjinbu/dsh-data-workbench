import {createHash} from 'node:crypto'
import {DemandCommandError} from './commands.mjs'

const text=x=>typeof x==='string'&&x.trim().length>0
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const fail=code=>{throw new DemandCommandError(code)}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const MAX_BYTES=2*1024*1024
const PREFIX='local-intake:'
const localRef=x=>typeof x?.locator==='string'&&x.locator.startsWith(PREFIX)

export function prepareLocalIntake(intake,materials){
 if(!object(intake)||!Array.isArray(intake.sourceRefs)||!Array.isArray(intake.attachments)||Object.hasOwn(intake,'localMaterials'))fail('INVALID_INPUT')
 const originals=[...intake.sourceRefs,...intake.attachments]
 if(originals.some(localRef))fail('INVALID_INPUT')
 if(materials===undefined)return structuredClone(intake)
 if(!Array.isArray(materials)||materials.length>32)fail('INVALID_INPUT')
 const ids=new Set(originals.map(x=>x?.id))
 let size=0
 const records=materials.map(m=>{
  if(!object(m)||Object.keys(m).some(k=>!['id','kind','text'].includes(k))||!text(m.id)||m.id.length>128||ids.has(m.id)||!['CHAT','DOCUMENT','TEXT'].includes(m.kind)||!text(m.text))fail('INVALID_INPUT')
  ids.add(m.id)
  const bytes=Buffer.from(m.text,'utf8')
  size+=bytes.length
  if(bytes.toString('utf8')!==m.text||size>MAX_BYTES)fail('INVALID_INPUT')
  const contentHash=digest(bytes)
  return {ref:{id:m.id,version:'1',kind:m.kind,locator:PREFIX+contentHash,contentHash,mediaType:'text/plain',utf16Length:m.text.length,byteLength:bytes.length},mediaType:'text/plain',text:m.text}
 })
 return {...structuredClone(intake),attachments:[...structuredClone(intake.attachments),...records.map(x=>x.ref)],localMaterials:records}
}

// Keep original bodies out of default intake/model projections. Fetch bounded
// fragments through the same original-source verification path as external sources.
export function projectLocalIntake(intake){
 if(!intake)return intake
 const {localMaterials,...projection}=intake
 return projection
}

export async function loadLocalIntakeMaterial({principal,demandId,ref,signal},intake,fallback){
 signal?.throwIfAborted()
 if(!localRef(ref)){
  if(typeof fallback!=='function')fail('CAPABILITY_UNAVAILABLE')
  return fallback({principal,demandId,ref,signal})
 }
 const matches=(intake?.localMaterials??[]).filter(x=>x.ref.id===ref.id&&x.ref.version===ref.version&&x.ref.locator===ref.locator&&x.ref.contentHash===ref.contentHash&&x.ref.kind===ref.kind)
 if(matches.length!==1)fail('SOURCE_REFERENCE_UNRESOLVED')
 const record=matches[0],bytes=Buffer.from(record.text,'utf8')
 if(bytes.length>MAX_BYTES||digest(bytes)!==ref.contentHash||ref.locator!==PREFIX+ref.contentHash||record.mediaType!=='text/plain')fail('SOURCE_HASH_MISMATCH')
 return {access:'ALLOW',tenantId:principal.tenantId,demandId,sourceId:ref.id,version:ref.version,locator:ref.locator,mediaType:record.mediaType,bytes}
}
