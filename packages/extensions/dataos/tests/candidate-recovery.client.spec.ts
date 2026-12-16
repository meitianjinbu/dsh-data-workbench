import { describe, expect, it } from 'vitest'
import { verifyRecoveredCandidate } from '../src/client/candidate-recovery.ts'
import type { PortRequest } from '../src/types.ts'
const port: PortRequest = { demandId:'d1', portId:'out', releaseHash:'b'.repeat(64), productRef:{kind:'DataProduct',domainId:'sales',id:'p1',version:'1',contentHash:'a'.repeat(64)} }
describe('candidate recovery', () => {
  it('rejects a cross-project or mismatched baseline response', async () => {
    expect(await verifyRecoveredCandidate({status:'available',documentJson:'{}',contentHash:'c'.repeat(64)},port,'other','d'.repeat(64))).toBeUndefined()
    expect(await verifyRecoveredCandidate({status:'unavailable'},port,'candidate','d'.repeat(64))).toBeUndefined()
  })
})
