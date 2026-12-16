import { describe, expect, it } from 'vitest'
import { verifyRecoveredCandidate } from '../src/client/candidate-recovery.ts'
import type { PortRequest } from '../src/types.ts'
import {hash} from '../src/client/contract-view.ts'
const port: PortRequest = { demandId:'d1', portId:'out', releaseHash:'b'.repeat(64), productRef:{kind:'DataProduct',domainId:'sales',id:'p1',version:'1',contentHash:'a'.repeat(64)} }
describe('candidate recovery', () => {
  it('verifies the selected roster identity and document hash, not just candidate ID',async()=>{
    const baseline={kind:'DataContract',id:'c',version:'1',apiVersion:'v3.2.0',description:{purpose:'published'}}
    const document={...baseline,description:{purpose:'saved'}}
    const baseHash=await hash(baseline),candidateHash=await hash(document)
    const doc={kind:'ContractChangeCandidate',id:'candidate',demandId:port.demandId,authorized:false,status:'CANDIDATE',base:{productRef:port.productRef,portId:port.portId,releaseHash:port.releaseHash,contractRef:{contentHash:baseHash}},document,candidateHash}
    const contentHash=await hash(doc)
    const result={status:'available' as const,documentJson:JSON.stringify(doc),contentHash}
    const selected={id:doc.id,contentHash,candidateHash}
    expect(await verifyRecoveredCandidate(result,port,doc.id,baseHash,baseline,selected)).toBe(JSON.stringify(document,null,2))
    expect(await verifyRecoveredCandidate(result,port,doc.id,baseHash,baseline,{...selected,candidateHash:'f'.repeat(64)})).toBeUndefined()
    expect(await verifyRecoveredCandidate(result,port,doc.id,baseHash,baseline,{...selected,contentHash:'f'.repeat(64)})).toBeUndefined()
  })
  it('rejects a cross-project or mismatched baseline response', async () => {
    expect(await verifyRecoveredCandidate({status:'available',documentJson:'{}',contentHash:'c'.repeat(64)},port,'other','d'.repeat(64))).toBeUndefined()
    expect(await verifyRecoveredCandidate({status:'unavailable'},port,'candidate','d'.repeat(64))).toBeUndefined()
  })
})
