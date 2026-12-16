import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { readPortFrame, type PortRequest } from './dataos-port-reader.ts'
import { nativeDocumentHash } from './native-contracts.mjs'

const contract = { kind: 'DataContract', id: 'c', version: '1' }
const request: PortRequest = {
  demandId: 'd1', portId: 'out', releaseHash: 'b'.repeat(64),
  productRef: { kind: 'DataProduct', domainId: 'sales', id: 'p', version: '1', contentHash: 'a'.repeat(64) },
}
const result = {
  productRef: request.productRef, portId: request.portId, releaseHash: request.releaseHash,
  contract, contractRef: { kind: 'DataContract', domainId: 'sales', id: 'c', version: '1', contentHash: nativeDocumentHash(contract) },
  productContext: { name: 'Product', portDescription: 'Output' },
  authorized: false, dataAccessGranted: false, otherPorts: ['private'],
}
describe('DataOS Host port read', () => {
  it('only returns the authorized port projection', async () => {
    const frame = await readPortFrame({ resolveDemandProductPort: async (context, query) => {
      expect(context).toBe('opaque'); expect(query).toEqual(request); return result
    } }, 'opaque', request, new AbortController().signal)
    expect(frame.status).toBe('available')
    if (frame.status !== 'available') throw Error('missing view')
    expect(JSON.parse(frame.viewJson)).toMatchObject({ port: { id: 'out' }, dataAccessGranted: false })
    expect(frame.viewJson).not.toContain('private')
  })
  it('projects only bounded historical demand verification summaries after authorized port read',async()=>{
    const frame=await readPortFrame({
      resolveDemandProductPort:async()=>result,
      listConsumptionVerifications:async(context,query)=>{
        expect(context).toBe('opaque');expect(query).toEqual({demandId:'d1'})
        return Array.from({length:22},(_,i)=>({revision:i+1,agreementHash:'c'.repeat(64),componentStatus:'PASS' as const,consumptionStatus:'FAIL' as const,authorized:false as const,counterexamples:[{key:'private-row'}],evidenceRef:'private-evidence'}))
      }
    },'opaque',request,new AbortController().signal)
    if(frame.status!=='available')throw Error('missing view')
    const history=JSON.parse(frame.viewJson).verificationHistory
    expect(history).toMatchObject({demandId:'d1',scope:'DEMAND_HISTORY',hasMore:true,authorized:false})
    expect(history.records).toHaveLength(20);expect(history.records[0].revision).toBe(22)
    expect(frame.viewJson).not.toContain('private-row');expect(frame.viewJson).not.toContain('private-evidence')
  })
  it('does not read verification history when exact port authorization fails',async()=>{
    let called=false
    const frame=await readPortFrame({resolveDemandProductPort:async()=>({...result,portId:'other'}),listConsumptionVerifications:async()=>{called=true;return []}},'opaque',request,new AbortController().signal)
    expect(frame.status).toBe('unavailable');expect(called).toBe(false)
  })
  it('shows authorized baseline and component repair snapshots without exposing implementation details',async()=>{
    const demand={tenantId:'t',demandId:'d1',projectId:'p1',bpId:'bp',revision:9,status:'HANDED_OFF'}
    const document={demandId:'d1',revision:2,status:'BASELINED',authorized:true,components:[{id:'a',specification:'private-spec'},{id:'b'},{id:'c'},{id:'d'}]}
    const contentHash=createHash('sha256').update(JSON.stringify(document)).digest('hex')
    const handoff=(id:string)=>({demandId:'d1',agreementHash:contentHash,authorized:true,component:{id},authorizationId:'private-auth'})
    const states=[
      {componentId:'a',status:'INVALIDATED',handoff:handoff('a'),invalidation:{verificationRevision:1},repair:null},
      {componentId:'b',status:'HANDED_OFF',handoff:handoff('b'),invalidation:{verificationRevision:1},repair:{componentId:'b',agreementHash:contentHash,verificationRevision:1,implementationRef:'private-implementation'}},
      {componentId:'c',status:'HANDED_OFF',handoff:handoff('c'),invalidation:null,repair:null}
    ]
    const gateway={
      resolveDemandProductPort:async()=>result,
      getDemand:async()=>demand,
      getAgreementBaseline:async()=>({...document,contentHash}) as unknown as Awaited<ReturnType<import('./sqlite-gateway.mjs').SqliteReviewGateway['getAgreementBaseline']>>,
      getComponentState:async()=>states
    }
    const frame=await readPortFrame(gateway,'opaque',request,new AbortController().signal)
    if(frame.status!=='available')throw Error('missing frame')
    expect(JSON.parse(frame.viewJson).deliverySnapshot).toMatchObject({demandId:'d1',aggregateRevision:9,agreementHash:contentHash,scope:'DEMAND_DELIVERY_SNAPSHOT',authorized:false,components:[{id:'a',state:'INVALIDATED'},{id:'b',state:'REHANDED_OFF'},{id:'c',state:'HANDED_OFF'},{id:'d',state:'NOT_HANDED_OFF'}]})
    expect(frame.viewJson).not.toContain('private-')
    let reads=0
    const changed=await readPortFrame({...gateway,getDemand:async()=>({...demand,revision:9+reads++})},'opaque',request,new AbortController().signal)
    if(changed.status!=='available')throw Error('missing frame')
    expect(JSON.parse(changed.viewJson).deliverySnapshot).toBeUndefined()
    const foreign=await readPortFrame({...gateway,getComponentState:async()=>[{...states[0],handoff:handoff('foreign')}]},'opaque',request,new AbortController().signal)
    if(foreign.status!=='available')throw Error('missing frame')
    expect(JSON.parse(foreign.viewJson).deliverySnapshot).toBeUndefined()
  })
  it('refuses absent identity and mismatched contract hashes', async () => {
    const gateway = { resolveDemandProductPort: async () => ({ ...result, contract: { ...contract, name: 'tampered' } }) }
    expect(await readPortFrame(gateway, null, request, new AbortController().signal)).toEqual({ status: 'unavailable' })
    expect(await readPortFrame(gateway, 'opaque', request, new AbortController().signal)).toEqual({ status: 'unavailable' })
  })
  it('does not deliver a cancelled read', async () => {
    const controller = new AbortController()
    await expect(readPortFrame({ resolveDemandProductPort: async () => { controller.abort(); return result } }, 'opaque', request, controller.signal)).rejects.toThrow()
  })
})
