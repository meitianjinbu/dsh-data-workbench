import {describe,expect,it} from 'vitest'
import {lifecycleProjection} from '../src/client/lifecycle-projection.ts'
import type {PortView} from '../src/client/contract-view.ts'
const editing={kind:'editing'} as const
const baseHash='a'.repeat(64)
const view:PortView={productName:'Orders',port:{id:'out',description:'Declared output'},contractRef:{id:'orders',version:'1.2.0',contentHash:baseHash},contract:{id:'orders',version:'1.2.0',kind:'DataContract',status:'active',schema:[{name:'orders',properties:[{name:'amount'}]}]}}
describe('lifecycle projection from authorized facts',()=>{
  it('distinguishes declared asset status, local candidate and unknown runtime evidence',()=>{
    const p=lifecycleProjection(view,editing,undefined)
    expect(p).toMatchObject({declaredStatus:'active',candidate:'editing',standard:'unknown',runtime:'unknown',consumers:'unavailable',history:'unavailable',fieldCount:1})
    expect(p.publishedRef.version).toBe('1.2.0')
  })
  it('does not promote standard validation or a saved candidate into approval or publication',()=>{
    const p=lifecycleProjection(view,{kind:'saved',candidate:{id:'candidate-1',contentHash:'c'.repeat(64),documentJson:'{}'}},{status:'valid',baseHash,candidateHash:'b'.repeat(64),authorized:false})
    expect(p).toMatchObject({candidate:'saved',candidateId:'candidate-1',standard:'passed',compatibility:'unknown',semantic:'unknown',consumption:'unknown',runtime:'unknown'})
    expect(p.publishedRef.version).toBe('1.2.0')
  })
  it('does not treat validation of another baseline as evidence for this contract',()=>{
    expect(lifecycleProjection(view,editing,{status:'valid',baseHash:'d'.repeat(64),candidateHash:'b'.repeat(64),authorized:false}).standard).toBe('unknown')
    expect(lifecycleProjection(view,editing,{status:'unavailable',authorized:false}).standard).toBe('unavailable')
  })
})
