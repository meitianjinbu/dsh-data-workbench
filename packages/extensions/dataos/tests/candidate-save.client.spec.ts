import { describe, expect, it } from 'vitest'
import { prepareCandidateSave, matchesReceipt } from '../src/client/candidate-save.ts'
import type { PortRequest, CandidateResult } from '../src/types.ts'
const port: PortRequest = { demandId: 'd1', portId: 'out', releaseHash: 'b'.repeat(64), productRef: {kind:'DataProduct',domainId:'sales',id:'p1',version:'1',contentHash:'a'.repeat(64)} }
const valid: CandidateResult = { status:'valid',baseHash:'c'.repeat(64),candidateHash:'d'.repeat(64),authorized:false }
describe('candidate save', () => {
  it('binds exact payload, base and observed revision to a stable retry key', () => {
    const command = prepareCandidateSave(port,valid.baseHash,'{}',valid,8,'cmd1')
    expect(command).toMatchObject({ expectedRevision:8,commandId:'cmd1',idempotencyKey:'cmd1',documentJson:'{}',candidateHash:valid.candidateHash })
    expect(matchesReceipt(command,{status:'CANDIDATE',id:'candidate1',contentHash:'e'.repeat(64),candidateHash:valid.candidateHash,aggregateRevision:9,authorized:false})).toBe(true)
    expect(matchesReceipt(command,{status:'unavailable',authorized:false})).toBe(false)
  })
  it('rejects mismatched baselines or unavailable validation', () => {
    expect(()=>prepareCandidateSave(port,'other','{}',valid,8,'cmd1')).toThrow()
    expect(()=>prepareCandidateSave(port,valid.baseHash,'{}',{status:'unavailable',authorized:false},8,'cmd1')).toThrow()
  })
})
