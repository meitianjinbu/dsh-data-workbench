import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
const fail=code=>{throw Object.assign(Error(code),{code})}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const MAX_OUTPUT=65536
/** Local host adapter only. Fixed argv, no shell, source via stdin, bounded
 * stdout and wall time; await child close on cancellation. */
export function runLocalParser(executable,args,bytes,signal,{binary=false,maxOutput=MAX_OUTPUT}={}){
 if(!Number.isSafeInteger(maxOutput)||maxOutput<1||maxOutput>8*1024*1024)fail('INVALID_PARSER_CONFIGURATION')
 signal?.throwIfAborted()
 return new Promise((resolve,reject)=>{
  const child=spawn(executable,args,{stdio:['pipe','pipe','ignore'],shell:false,windowsHide:true})
  let failure,finished=false,size=0
  const chunks=[]
  const stop=error=>{failure??=error;if(!finished)child.kill('SIGKILL')}
  const abort=()=>stop(signal.reason??Error('ABORTED'))
  const timer=setTimeout(()=>stop(Error('PARSER_TIMEOUT')),15000)
  signal?.addEventListener('abort',abort,{once:true})
  if(signal?.aborted)abort()
  child.on('error',error=>{failure??=error})
  child.stdin.on('error',error=>{failure??=error})
  child.stdout.on('data',chunk=>{size+=chunk.length;if(size>maxOutput)stop(Error('PARSER_OUTPUT_TOO_LARGE'));else if(!failure)chunks.push(chunk)})
  child.on('close',code=>{
   finished=true;clearTimeout(timer);signal?.removeEventListener('abort',abort)
   if(failure||code!==0)reject(failure??Error('PARSER_FAILED'))
   else{const output=Buffer.concat(chunks);resolve(binary?output:output.toString('utf8'))}
  })
  child.stdin.end(bytes)
 })
}
const normalize=value=>{
 if(typeof value!=='string'||value.length>8192)fail('INVALID_SOURCE_EXTRACTION')
 return value.replace(/\r\n/g,'\n').replace(/\f/g,'').trim()
}
export function createLocalOriginalExtraction({run=runLocalParser,verifyPage,verifyRegion,extractScannedPage,verifyScannedPage,cropImage,imageDimensions,ocrLanguage='eng'}={}){
 if(typeof run!=='function'||typeof ocrLanguage!=='string'||!/^[a-z_]+(?:\+[a-z_]+)*$/.test(ocrLanguage))fail('INVALID_PARSER_CONFIGURATION')
 async function prepare({bytes,ref,locator,signal}){
  signal?.throwIfAborted()
  if(!(bytes instanceof Uint8Array)||bytes.length>8*1024*1024||sha(bytes)!==ref?.contentHash)fail('SOURCE_HASH_MISMATCH')
  if(ref.mediaType==='application/pdf'){
   const match=/^page:([1-9][0-9]{0,4})$/.exec(locator)
   if(!match)fail('INVALID_SOURCE_RANGE')
   const page=Number(match[1]),info=await run('pdfinfo',['-'],bytes,signal)
   const count=[...info.matchAll(/^Pages:\s+(\d+)\s*$/gm)].at(-1)
   if(!count||page>Number(count[1]))fail('INVALID_SOURCE_RANGE')
   return {page}
  }
  const m=/^region:([0-9]{1,5}):([0-9]{1,5}):([1-9][0-9]{0,4}):([1-9][0-9]{0,4})$/.exec(locator)
  if(!m||!['image/png','image/jpeg','image/webp'].includes(ref.mediaType))fail('INVALID_SOURCE_RANGE')
  if(typeof imageDimensions!=='function'||typeof cropImage!=='function')fail('CAPABILITY_UNAVAILABLE')
  const [left,top,width,height]=m.slice(1).map(Number),region={left,top,width,height}
  const d=await imageDimensions({bytes,mediaType:ref.mediaType,signal})
  if(!Number.isSafeInteger(d?.width)||!Number.isSafeInteger(d?.height)||d.width<1||d.height<1||d.width*d.height>16000000||left+width>d.width||top+height>d.height||width*height>4000000)fail('INVALID_SOURCE_RANGE')
  return {region}
 }
 async function extractOriginal(input){
  const {bytes,ref,locator,signal}=input,selection=await prepare(input)
  let result,method
  if(selection.page){
   const p=String(selection.page)
   result=await run('pdftotext',['-f',p,'-l',p,'-layout','-','-'],bytes,signal)
   method='POPPLER_TEXT'
   if(!normalize(result)&&typeof extractScannedPage==='function'){
    result=await extractScannedPage({bytes,page:selection.page,signal});method='RENDERED_PDF_OCR'
   }
  }else{
   const crop=await cropImage({bytes,mediaType:ref.mediaType,region:selection.region,signal})
   if(!(crop instanceof Uint8Array)||crop.length>8*1024*1024)fail('INVALID_SOURCE_EXTRACTION')
   result=await run('tesseract',['stdin','stdout','-l',ocrLanguage,'--psm','6'],crop,signal)
   method='TESSERACT_REGION'
  }
  signal?.throwIfAborted()
  return {locator,contentHash:ref.contentHash,method,text:normalize(result)}
 }
 async function verifyOriginal(input){
  const {bytes,ref,locator,signal,quote}=input,selection=await prepare(input)
  let independent=selection.page?verifyPage:verifyRegion
  if(selection.page&&typeof extractScannedPage==='function'){
   const p=String(selection.page),layer=await run('pdftotext',['-f',p,'-l',p,'-layout','-','-'],bytes,signal)
   if(!normalize(layer)){
    if(typeof verifyScannedPage!=='function'||verifyScannedPage===extractScannedPage)fail('INDEPENDENT_CONTROL_REQUIRED')
    independent=verifyScannedPage
   }
  }
  if(typeof independent!=='function')fail('CAPABILITY_UNAVAILABLE')
  if(typeof quote!=='string'||!quote.trim()||quote.length>8192)fail('INVALID_CANDIDATE')
  const result=normalize(await independent({bytes,mediaType:ref.mediaType,...selection,signal}))
  signal?.throwIfAborted()
  return {locator,contentHash:ref.contentHash,method:selection.page?'INDEPENDENT_PDF_QUOTE':'INDEPENDENT_IMAGE_QUOTE',independent:true,outcome:result.includes(normalize(quote))?'PASS':'FAIL'}
 }
 return Object.freeze({extractOriginal,verifyOriginal})
}
