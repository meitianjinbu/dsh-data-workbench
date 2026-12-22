import {describe,expect,it,vi} from 'vitest'
import DataOSRemote from '../src/index.ts'
import {decodeOwnedAssetFrame,decodeOwnedAssetQuery} from '../src/owned-assets.ts'
import type {OwnedAssetFrame,OwnedAssetQuery,OwnedAssetRef} from '../src/types.ts'

const clock=vi.hoisted(()=>({wait:vi.fn()}))
vi.mock('node:timers/promises',()=>({setTimeout:clock.wait}))
const ref:OwnedAssetRef={kind:'DataProduct',domainId:'sales',id:'renewal',version:'1',contentHash:'a'.repeat(64)}
const query:OwnedAssetQuery={scope:'revision',ref}
const base={status:'available' as const,authorized:false as const,dataAccessGranted:false as const,hasMore:false}
const inventory:Extract<OwnedAssetFrame,{scope:'inventory'}>={...base,scope:'inventory',domainId:'sales',items:[{ref,name:'Renewal',publication:{status:'NOT_PUBLISHED'}}]}
const revision:Extract<OwnedAssetFrame,{scope:'revision'}>={...base,scope:'revision',ref,name:'Renewal',publication:{status:'NOT_PUBLISHED'},purpose:'Renewal purpose',apiVersion:'v1.1.0',schemas:[],ports:[{direction:'output',id:'monthly',name:'Monthly'}]}

describe('strict owned asset wire observations',()=>{
 it('accepts exact scope and refuses excess fields, wrong domains and duplicate immutable identities',()=>{
  expect(decodeOwnedAssetQuery(query)).toEqual(query)
  expect(decodeOwnedAssetQuery({...query,actorId:'spoofed'})).toBeUndefined()
  expect(decodeOwnedAssetQuery({scope:'revision',ref:{...ref,contentHash:'bad'}})).toBeUndefined()
  expect(decodeOwnedAssetFrame({...base,scope:'domains',domains:['sales']},{scope:'domains'})).toEqual({...base,scope:'domains',domains:['sales']})
  expect(decodeOwnedAssetFrame({...base,scope:'domains',domains:['sales','sales']},{scope:'domains'})).toBeUndefined()
  expect(decodeOwnedAssetFrame(inventory,{scope:'inventory',domainId:'sales'})).toEqual(inventory)
  expect(decodeOwnedAssetFrame(inventory,{scope:'inventory',domainId:'finance'})).toBeUndefined()
  expect(decodeOwnedAssetFrame({...inventory,items:[...inventory.items,{...inventory.items[0],ref:{...ref,contentHash:'b'.repeat(64)}}]},{scope:'inventory',domainId:'sales'})).toBeUndefined()
  expect(decodeOwnedAssetFrame(revision,query)).toEqual(revision)
  expect(decodeOwnedAssetFrame({...revision,ports:[{...revision.ports[0],url:'secret'}]},query)).toBeUndefined()
  expect(decodeOwnedAssetFrame({...revision,document:{password:'secret'}},query)).toBeUndefined()
  expect(decodeOwnedAssetFrame({...revision,dataAccessGranted:true},query)).toBeUndefined()
  expect(decodeOwnedAssetFrame({...revision,ref:{...ref,contentHash:'b'.repeat(64)}},query)).toBeUndefined()
  expect(decodeOwnedAssetFrame({...revision,publication:{status:'PUBLISHED',releaseHash:'bad'}},query)).toBeUndefined()
 })
 it('decodes contract schema metadata but rejects publication rights and unbounded detail',()=>{
  const contract={...ref,kind:'DataContract' as const}
  const request={scope:'revision' as const,ref:contract}
  const fields=[{name:'account_id',logicalType:'string'}]
  const result={...base,scope:'revision' as const,ref:contract,name:'Contract',publication:{status:'NOT_APPLICABLE' as const},apiVersion:'v3.2.0',ports:[],schemas:[{name:'renewal',fields,hasMore:false}]}
  expect(decodeOwnedAssetFrame(result,request)).toEqual(result)
  expect(decodeOwnedAssetFrame({...result,publication:{status:'PUBLISHED',releaseHash:'b'.repeat(64)}},request)).toBeUndefined()
  expect(decodeOwnedAssetFrame({...result,schemas:[{...result.schemas[0],fields:[...fields,{...fields[0],logicalType:'invalid'}]}]},request)).toBeUndefined()
  expect(decodeOwnedAssetFrame({...result,schemas:[{...result.schemas[0],hasMore:true}]},request)).toBeUndefined()
  expect(decodeOwnedAssetFrame({...result,schemas:[{...result.schemas[0],fields:Array.from({length:51},(_,i)=>({name:'field_'+i,logicalType:'string'}))}]},request)).toBeUndefined()
 })
})
function start(request:unknown,read:()=>Promise<OwnedAssetFrame>){
 const caller=new AbortController(),lease=new AbortController(),lifetime=new AbortController(),context={}
 const receiver={lifetime,ctx:{invocation:{peer:{signal:caller.signal}},dataosAuthority:{lease:()=>({context,signal:lease.signal}),readOwnedAssets:read}}}
 const stream:AsyncIterable<OwnedAssetFrame>=Reflect.apply(DataOSRemote.prototype.followOwnedAssets,receiver,[request,caller.signal])
 return {iterator:stream[Symbol.asyncIterator](),caller,lease,context}
}
describe('owned assets Remote generation',()=>{
 it('re-observes exact domain metadata, emits changed publication state and ends on revoked lease',async()=>{
  clock.wait.mockReset().mockResolvedValue(undefined)
  const published:OwnedAssetFrame={...revision,publication:{status:'PUBLISHED',releaseHash:'b'.repeat(64)}}
  const read=vi.fn(async()=>published).mockResolvedValueOnce(revision).mockResolvedValueOnce({...revision})
  const {iterator,caller,lease,context}=start(query,read)
  let next:Promise<IteratorResult<OwnedAssetFrame>>|undefined
  try{
   expect((await iterator.next()).value).toEqual(revision)
   next=iterator.next()
   await vi.waitFor(()=>expect(read).toHaveBeenCalledTimes(3),{timeout:500})
   expect((await next).value).toEqual(published)
   expect(read).toHaveBeenLastCalledWith(context,query,expect.any(AbortSignal))
   lease.abort()
   expect((await iterator.next()).value).toEqual({status:'unavailable'})
   expect((await iterator.next()).done).toBe(true)
   expect(read).toHaveBeenCalledTimes(3)
  }finally{caller.abort();await next;await iterator.return?.()}
 })
 it('never yields a late in-flight frame after scope withdrawal and rejects a malformed selector before a Host read',async()=>{
  clock.wait.mockReset().mockResolvedValue(undefined)
  let complete!:(value:OwnedAssetFrame)=>void
  const read=vi.fn(()=>new Promise<OwnedAssetFrame>(resolve=>{complete=resolve}))
  const {iterator,caller,lease}=start(query,read)
  try{
   const pending=iterator.next()
   await vi.waitFor(()=>expect(read).toHaveBeenCalledTimes(1))
   lease.abort();complete(revision)
   expect((await pending).value).toEqual({status:'unavailable'})
   expect((await iterator.next()).done).toBe(true)
  }finally{caller.abort();await iterator.return?.()}
  const denied=start({...query,tenantId:'injected'},read)
  try{
   expect((await denied.iterator.next()).value).toEqual({status:'unavailable'})
   expect((await denied.iterator.next()).done).toBe(true)
   expect(read).toHaveBeenCalledTimes(1)
  }finally{denied.caller.abort();await denied.iterator.return?.()}
 })
})
