import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createLocalOriginalExtraction} from '../src/local-original-extraction.mjs'
const bytes=Buffer.from('%PDF-1.7\nfixture')
const ref={mediaType:'application/pdf',contentHash:createHash('sha256').update(bytes).digest('hex')}
test('page extraction is bounded and independent quote check re-reads through a separate parser',async()=>{
 const calls=[]
 const provider=createLocalOriginalExtraction({run:async(exe,args,input)=>{
  calls.push({exe,args});assert.deepEqual(input,bytes)
  return exe==='pdfinfo'?'Pages: 2\n':exe==='pdftotext'?'Inventory 10\n':'Inventory 10\n'
 },verifyPage:async({page,bytes})=>{calls.push({page,bytes});return 'Inventory 10'}})
 const input={bytes,ref,locator:'page:2'}
 assert.equal((await provider.extractOriginal(input)).text,'Inventory 10')
 assert.equal((await provider.verifyOriginal({...input,quote:'Inventory 10'})).outcome,'PASS')
 assert.equal((await provider.verifyOriginal({...input,quote:'Inventory 14'})).outcome,'FAIL')
 assert.equal(calls.filter(c=>c.page===2).length,2)
 await assert.rejects(()=>provider.extractOriginal({...input,locator:'page:3'}),/INVALID_SOURCE_RANGE/)
 await assert.rejects(()=>provider.extractOriginal({...input,bytes:Buffer.from('tampered')}),/SOURCE_HASH_MISMATCH/)
})
test('screenshot OCR uses bounded crop and rejects out-of-bounds region',async()=>{
 const image=Buffer.from('image fixture'),ref={mediaType:'image/png',contentHash:createHash('sha256').update(image).digest('hex')}
 const provider=createLocalOriginalExtraction({run:async(exe,args,input)=>{assert.equal(exe,'tesseract');assert.equal(input.toString(),'crop');return 'SKU A'},cropImage:async({region})=>{assert.deepEqual(region,{left:1,top:2,width:3,height:4});return Buffer.from('crop')},imageDimensions:async()=>({width:10,height:10}),verifyRegion:async()=> 'SKU A'})
 assert.equal((await provider.extractOriginal({bytes:image,ref,locator:'region:1:2:3:4'})).text,'SKU A')
 await assert.rejects(()=>provider.extractOriginal({bytes:image,ref,locator:'region:9:9:3:4'}),/INVALID_SOURCE_RANGE/)
})
