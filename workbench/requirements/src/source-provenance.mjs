import {createHash} from 'node:crypto'
const text=x=>typeof x==='string'&&x.trim().length>0
const fail=code=>{throw Object.assign(Error(code),{code})}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
// Original bytes are owned by the attachment service. Never fetch arbitrary model URLs.
// Offsets are UTF-16 code units, not byte offsets or image OCR coordinates.
export async function readIntakeFragment({principal,demandId,intake,request,load,signal}={}){
 signal?.throwIfAborted()
 if(!text(principal?.tenantId)||!text(principal?.actorId)||!text(demandId)||!principal.roles?.includes('DATA_BP'))fail('FORBIDDEN')
 if(typeof load!=='function')fail('CAPABILITY_UNAVAILABLE')
 const {sourceId,version,start,end}=request??{}
 if(!text(sourceId)||!text(version)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end-start>8192)fail('INVALID_SOURCE_RANGE')
 const refs=[...(intake?.sourceRefs??[]),...(intake?.attachments??[])].filter(x=>x?.id===sourceId&&x.version===version)
 if(refs.length!==1)fail('SOURCE_REFERENCE_UNRESOLVED')
 const ref=structuredClone(refs[0])
 if(!text(ref.locator)||!/^[a-f0-9]{64}$/.test(ref.contentHash??''))fail('SOURCE_NOT_PINNED')
 const result=await load({principal:structuredClone(principal),demandId,ref:structuredClone(ref),signal})
 signal?.throwIfAborted()
 if(result?.access!=='ALLOW'||result.tenantId!==principal.tenantId||result.demandId!==demandId||result.sourceId!==sourceId||result.version!==version||result.locator!==ref.locator)fail('FORBIDDEN')
 if(!(result.bytes instanceof Uint8Array)||result.bytes.byteLength>2*1024*1024)fail('INVALID_SOURCE_BYTES')
 const bytes=Buffer.from(result.bytes)
 if(sha(bytes)!==ref.contentHash)fail('SOURCE_HASH_MISMATCH')
 if(result.mediaType!=='text/plain')fail('SOURCE_FORMAT_UNSUPPORTED')
 let content
 try{content=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{fail('INVALID_SOURCE_BYTES')}
 if(end>content.length)fail('INVALID_SOURCE_RANGE')
 const splitsPair=i=>i>0&&i<content.length&&/[\uD800-\uDBFF]/.test(content[i-1])&&/[\uDC00-\uDFFF]/.test(content[i])
 if(splitsPair(start)||splitsPair(end))fail('INVALID_SOURCE_RANGE')
 return {tenantId:principal.tenantId,demandId,sourceId,version,contentHash:ref.contentHash,sourceLocator:ref.locator,locator:'utf16:'+start+':'+end,text:content.slice(start,end),assurance:'RETRIEVED_NOT_VERIFIED',authorized:false}
}
