import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createLocalOriginalExtraction} from '../src/local-original-extraction.mjs'
test('scanned PDF falls back to OCR but never treats that same OCR as independent proof',async()=>{
 const bytes=Buffer.from('%PDF-1.7'),ref={mediaType:'application/pdf',contentHash:createHash('sha256').update(bytes).digest('hex')}
 const provider=createLocalOriginalExtraction({run:async exe=>exe==='pdfinfo'?'Pages: 1':'',extractScannedPage:async()=> 'Stock 10',verifyPage:async()=> 'Stock 10'})
 const input={bytes,ref,locator:'page:1'}
 assert.equal((await provider.extractOriginal(input)).method,'RENDERED_PDF_OCR')
 await assert.rejects(()=>provider.verifyOriginal({...input,quote:'Stock 10'}),/INDEPENDENT_CONTROL_REQUIRED/)
 const separate=createLocalOriginalExtraction({run:async exe=>exe==='pdfinfo'?'Pages: 1':'',extractScannedPage:async()=> 'Stock 10',verifyScannedPage:async()=> 'Stock 10'})
 assert.equal((await separate.verifyOriginal({...input,quote:'Stock 10'})).outcome,'PASS')
})
