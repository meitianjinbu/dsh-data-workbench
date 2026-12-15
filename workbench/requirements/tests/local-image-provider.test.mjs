import test from 'node:test'
import assert from 'node:assert/strict'
import {createLocalImageProvider,createRenderedPageVerifier} from '../src/local-image-provider.mjs'
test('image dimensions and crop use fixed arguments and bounded binary output',async()=>{
 const calls=[],bytes=Buffer.from('image')
 const provider=createLocalImageProvider({run:async(exe,args,input,signal,options)=>{
  calls.push({exe,args,options});assert.deepEqual(input,bytes)
  return args.includes('%w %h')?'100 80':Buffer.from([137,80,78,71,13,10,26,10])
 }})
 assert.deepEqual(await provider.imageDimensions({bytes,mediaType:'image/png'}),{width:100,height:80})
 const cropped=await provider.cropImage({bytes,mediaType:'image/png',region:{left:5,top:7,width:20,height:30}})
 assert.equal(cropped.length,8)
 assert.ok(calls[2].args.includes('20x30+5+7'))
 assert.equal(calls[2].options.binary,true)
 await assert.rejects(()=>provider.cropImage({bytes,mediaType:'image/png',region:{left:95,top:7,width:20,height:30}}),/INVALID_SOURCE_RANGE/)
})
test('page rendering and OCR re-read original bytes and enforce returned page identity',async()=>{
 const bytes=Buffer.from('%PDF-1.7'),png=Buffer.from([137,80,78,71,13,10,26,10])
 const officeKit={renderImages:async(request,signal)=>{
  assert.deepEqual(request.pages,[2]);assert.equal(request.maxImages,1)
  const source=await request.source.read(signal,request.maxBytes)
  assert.deepEqual(source.bytes,bytes)
  return {pageCount:3,images:[{page:2,png,width:100,height:100}]}
 }}
 const verify=createRenderedPageVerifier({officeKit,run:async(exe,args,input)=>{assert.equal(exe,'tesseract');assert.deepEqual(input,png);return 'Inventory 10'}})
 assert.equal(await verify({bytes,page:2}), 'Inventory 10')
 await assert.rejects(()=>createRenderedPageVerifier({officeKit:{renderImages:async()=>({pageCount:3,images:[{page:1,png,width:100,height:100}]})}})({bytes,page:2}),/INVALID_SOURCE_EXTRACTION/)
})
