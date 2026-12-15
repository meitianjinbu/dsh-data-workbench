import {createHash} from 'node:crypto'
import {runLocalParser} from './local-original-extraction.mjs'
const fail=code=>{throw Object.assign(Error(code),{code})}
const sha=b=>createHash('sha256').update(b).digest('hex')
const PNG=Buffer.from([137,80,78,71,13,10,26,10])
const formats={'image/png':'png:-','image/jpeg':'jpeg:-','image/webp':'webp:-'}
const limits=['-limit','memory','128MiB','-limit','map','128MiB','-limit','disk','0','-limit','area','16MP','-limit','thread','1','-limit','time','10']
const positive=x=>Number.isSafeInteger(x)&&x>0
function format(bytes,mediaType){
 if(!(bytes instanceof Uint8Array)||bytes.length>8*1024*1024||!Object.hasOwn(formats,mediaType))fail('INVALID_SOURCE_BYTES')
 return formats[mediaType]
}
/** Fixed ImageMagick input coder and crop geometry; no model-supplied argv,
 * filesystem path, shell command or URL. Decoder remains a host dependency. */
export function createLocalImageProvider({run=runLocalParser,executable='magick'}={}){
 if(!['magick','convert'].includes(executable))fail('INVALID_PARSER_CONFIGURATION')
 async function imageDimensions({bytes,mediaType,signal}){
  const input=format(bytes,mediaType)
  const result=await run(executable,[...limits,input,'-format','%w %h','info:'],bytes,signal)
  const m=/^(\d+) (\d+)$/.exec(result.trim())
  if(!m)fail('INVALID_SOURCE_EXTRACTION')
  const [width,height]=m.slice(1).map(Number)
  if(!positive(width)||!positive(height)||width*height>16000000)fail('INVALID_SOURCE_RANGE')
  return {width,height}
 }
 async function cropImage({bytes,mediaType,region,signal}){
  const input=format(bytes,mediaType),d=await imageDimensions({bytes,mediaType,signal})
  const {left,top,width,height}=region??{}
  if(!Number.isSafeInteger(left)||left<0||!Number.isSafeInteger(top)||top<0||!positive(width)||!positive(height)||width*height>4000000||left+width>d.width||top+height>d.height)fail('INVALID_SOURCE_RANGE')
  const output=await run(executable,[...limits,input,'-crop',width+'x'+height+'+'+left+'+'+top,'+repage','-strip','png:-'],bytes,signal,{binary:true,maxOutput:8*1024*1024})
  if(!(output instanceof Uint8Array)||output.length>8*1024*1024||!Buffer.from(output).subarray(0,8).equals(PNG))fail('INVALID_SOURCE_EXTRACTION')
  return output
 }
 return Object.freeze({imageDimensions,cropImage})
}
/** PDF text extraction and rendered-page OCR are different observation paths.
 * OCR disagreement is a verification failure, never silently converted to PASS. */
export function createRenderedPageVerifier({officeKit,run=runLocalParser,ocrLanguage='eng'}={}){
 if(typeof officeKit?.renderImages!=='function'||!/^[a-z_]+(?:\+[a-z_]+)*$/.test(ocrLanguage))fail('INVALID_PARSER_CONFIGURATION')
 return async({bytes,page,signal})=>{
  if(!(bytes instanceof Uint8Array)||bytes.length>8*1024*1024||!positive(page))fail('INVALID_SOURCE_RANGE')
  const digest=sha(bytes),maxBytes=8*1024*1024
  const result=await officeKit.renderImages({extension:'pdf',source:{key:'workbench-original:'+digest,version:digest,bytes:bytes.length,async read(readSignal,max){readSignal?.throwIfAborted();if(bytes.length>max)fail('INVALID_SOURCE_BYTES');return {bytes:Buffer.from(bytes),version:digest}}},pages:[page],dpi:144,maxImages:1,maxPixels:16000000,maxDimension:6000,maxBytes},signal)
  const image=result?.images?.[0]
  if(result?.images?.length!==1||image?.page!==page||!positive(image.width)||!positive(image.height)||image.width*image.height>16000000||!(image.png instanceof Uint8Array)||image.png.length>maxBytes||!Buffer.from(image.png).subarray(0,8).equals(PNG))fail('INVALID_SOURCE_EXTRACTION')
  return run('tesseract',['stdin','stdout','-l',ocrLanguage,'--psm','3'],image.png,signal)
 }
}
