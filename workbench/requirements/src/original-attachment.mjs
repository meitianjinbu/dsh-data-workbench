import {createHash} from 'node:crypto'
import {DemandCommandError} from './commands.mjs'
const sha=x=>createHash('sha256').update(x).digest('hex')
const text=x=>typeof x==='string'&&x.trim().length>0
const fail=code=>{throw new DemandCommandError(code)}
const prefix='dsh-original:'
const types=new Set(['application/pdf','image/png','image/jpeg','image/webp'])
const MAX_BYTES=8*1024*1024
export const isOriginalRef=ref=>typeof ref?.locator==='string'&&ref.locator.startsWith(prefix)
function matchesType(b,t){
 if(t==='application/pdf')return b.subarray(0,5).toString()==='%PDF-'
 if(t==='image/png')return b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
 if(t==='image/jpeg')return b[0]===255&&b[1]===216&&b[2]===255
 return b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP'
}
export async function admitOriginals(intake,originals,attachments){
 if([...intake.sourceRefs,...intake.attachments].some(isOriginalRef))fail('INVALID_INPUT')
 if(originals===undefined)return intake
 if(!Array.isArray(originals)||originals.length>16)fail('INVALID_INPUT')
 if(typeof attachments?.saveFile!=='function')fail('CAPABILITY_UNAVAILABLE')
 const ids=new Set([...intake.sourceRefs,...intake.attachments].map(x=>x?.id))
 let total=0
 const inputs=originals.map(x=>{
  if(!x||Object.keys(x).some(k=>!['id','name','mediaType','data'].includes(k))||!text(x.id)||x.id.length>128||ids.has(x.id)||!text(x.name)||x.name.length>128||/[\\/\x00-\x1f]/.test(x.name)||!types.has(x.mediaType)||typeof x.data!=='string'||x.data.length>Math.ceil(MAX_BYTES/3)*4)fail('INVALID_INPUT')
  ids.add(x.id)
  const bytes=Buffer.from(x.data,'base64')
  total+=bytes.length
  if(total>MAX_BYTES||bytes.toString('base64')!==x.data||!matchesType(bytes,x.mediaType))fail('INVALID_INPUT')
  return {id:x.id,name:x.name,mediaType:x.mediaType,bytes,contentHash:sha(bytes)}
 })
 const refs=[]
 for(const x of inputs){
  const file=await attachments.saveFile({data:x.bytes,name:x.name})
  if(file.attachmentId!==x.contentHash||file.bytes!==x.bytes.length||!text(file.name))fail('SOURCE_HASH_MISMATCH')
  refs.push({id:x.id,version:'1',kind:x.mediaType==='application/pdf'?'DOCUMENT':'SCREENSHOT',locator:prefix+x.contentHash,contentHash:x.contentHash,mediaType:x.mediaType,file})
 }
 return {...intake,attachments:[...intake.attachments,...refs]}
}
export async function readOriginal({intake,request,attachments,signal}){
 signal?.throwIfAborted()
 const refs=(intake?.attachments??[]).filter(x=>isOriginalRef(x)&&x.id===request.sourceId&&x.version===request.version)
 if(refs.length!==1)fail('SOURCE_REFERENCE_UNRESOLVED')
 const ref=refs[0],locator=request.locator
 if(typeof locator!=='string'||locator.length>128)fail('INVALID_SOURCE_RANGE')
 const page=/^page:([1-9][0-9]{0,4})$/.exec(locator)
 const region=/^region:([0-9]{1,5}):([0-9]{1,5}):([1-9][0-9]{0,4}):([1-9][0-9]{0,4})$/.exec(locator)
 if(ref.mediaType==='application/pdf'?!page:!region)fail('INVALID_SOURCE_RANGE')
 if(typeof attachments?.readFileStream!=='function')fail('CAPABILITY_UNAVAILABLE')
 if(ref.file?.attachmentId!==ref.contentHash||ref.locator!==prefix+ref.contentHash)fail('SOURCE_HASH_MISMATCH')
 const chunks=[];let size=0
 for await(const chunk of attachments.readFileStream(structuredClone(ref.file),signal)){
  signal?.throwIfAborted()
  if(!(chunk instanceof Uint8Array))fail('INVALID_SOURCE_BYTES')
  size+=chunk.length;if(size>MAX_BYTES)fail('INVALID_SOURCE_BYTES')
  chunks.push(Buffer.from(chunk))
 }
 const bytes=Buffer.concat(chunks)
 if(size!==ref.file.bytes||sha(bytes)!==ref.contentHash||!matchesType(bytes,ref.mediaType))fail('SOURCE_HASH_MISMATCH')
 return {ref:structuredClone(ref),locator,bytes}
}
