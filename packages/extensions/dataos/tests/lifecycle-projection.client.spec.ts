import {describe,expect,it} from 'vitest'
import {lifecycleProjection} from '../src/client/lifecycle-projection.ts'
import {decodeVerificationHistory,decodeDeliverySnapshot,type PortView} from '../src/client/contract-view.ts'
const editing={kind:'editing'} as const
const baseHash='a'.repeat(64)
const view:PortView={productName:'Orders',port:{id:'out',description:'Declared output'},contractRef:{id:'orders',version:'1.2.0',contentHash:baseHash},contract:{id:'orders',version:'1.2.0',kind:'DataContract',status:'active',schema:[{name:'orders',properties:[{name:'amount'}]}]}}
describe('lifecycle projection from authorized facts',()=>{
  it('keeps component handoff and repair separate from current verified delivery',()=>{
    const payload={demandId:'d1',aggregateRevision:9,agreementRevision:2,agreementHash:'c'.repeat(64),scope:'DEMAND_DELIVERY_SNAPSHOT',components:[{id:'a',state:'INVALIDATED',secret:'omit'},{id:'b',state:'REHANDED_OFF'}],hasMore:false,authorized:false}
    const snapshot=decodeDeliverySnapshot(payload,'d1')
    expect(snapshot?.components).toEqual([{id:'a',state:'INVALIDATED'},{id:'b',state:'REHANDED_OFF'}])
    expect(decodeDeliverySnapshot(payload,'d2')).toBeUndefined()
    expect(decodeDeliverySnapshot({...payload,components:[{id:'a',state:'PASS'}]},'d1')).toBeUndefined()
    expect(decodeDeliverySnapshot({...payload,components:[payload.components[0],payload.components[0]]},'d1')).toBeUndefined()
    const p=lifecycleProjection({...view,...(snapshot?{deliverySnapshot:snapshot}:{})},editing,undefined)
    expect(p.deliverySnapshot?.components[0]?.state).toBe('INVALIDATED')
    expect(p.consumption).toBe('unknown');expect(p.runtime).toBe('unknown')
  })
  it('shows historical demand evidence without promoting it to current consumption',()=>{
    const payload={demandId:'d1',scope:'DEMAND_HISTORY',records:[{revision:2,agreementHash:'b'.repeat(64),componentStatus:'PASS',consumptionStatus:'PASS',private:'omit'}],hasMore:false,authorized:false}
    const history=decodeVerificationHistory(payload,'d1')
    expect(history?.records[0]).not.toHaveProperty('private')
    expect(decodeVerificationHistory(payload,'other')).toBeUndefined()
    expect(decodeVerificationHistory({...payload,authorized:true},'d1')).toBeUndefined()
    expect(decodeVerificationHistory({...payload,records:[payload.records[0],payload.records[0]]},'d1')).toBeUndefined()
    const p=lifecycleProjection({...view,...(history?{verificationHistory:history}:{})},editing,undefined)
    expect(p.verificationHistory?.records[0]?.consumptionStatus).toBe('PASS')
    expect(p.consumption).toBe('unknown');expect(p.runtime).toBe('unknown');expect(p.standard).toBe('unknown')
  })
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
