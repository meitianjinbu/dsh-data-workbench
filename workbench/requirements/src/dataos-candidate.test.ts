import { describe, expect, it } from 'vitest'
import { validatePortCandidate } from './dataos-candidate.ts'
import { nativeDocumentHash } from './native-contracts.mjs'
import type { PortRequest } from './dataos-port-reader.ts'

const contract = { kind: 'DataContract', apiVersion: 'v3.2.0', id: 'c1', version: '1.0.0', name: 'Orders' }
const contractHash = nativeDocumentHash(contract)
const port: PortRequest = { demandId: 'd1', portId: 'out', releaseHash: 'b'.repeat(64), productRef: { kind: 'DataProduct', domainId: 'sales', id: 'p1', version: '1', contentHash: 'a'.repeat(64) } }
const gateway = { resolveDemandProductPort: async () => ({
  productRef: port.productRef, portId: port.portId, releaseHash: port.releaseHash,
  contractRef: { kind: 'DataContract', domainId: 'sales', id: contract.id, version: contract.version, contentHash: contractHash },
  contract, productContext: { name: 'Orders', portDescription: 'Orders' }, authorized: false, dataAccessGranted: false,
}) }
const validate = (document: unknown, baseHash = contractHash) => validatePortCandidate(gateway, {}, { port, baseHash, documentJson: JSON.stringify(document) }, new AbortController().signal)
describe('Host candidate schema validation', () => {
  it('validates the pinned ODCS schema without granting write or data access', async () => {
    const result = await validate({ ...contract, name: 'Revised orders' })
    expect(result).toMatchObject({ status: 'valid', baseHash: contractHash, authorized: false })
  })
  it('does not load unrelated delivery or verification history during baseline validation',async()=>{
    const reads:string[]=[]
    const extended={...gateway,listConsumptionVerifications:async()=>{reads.push('history');return []},getDemand:async()=>{reads.push('demand');throw Error('unexpected read')}}
    const result=await validatePortCandidate(extended,{}, {port,baseHash:contractHash,documentJson:JSON.stringify(contract)},new AbortController().signal)
    expect(result.status).toBe('valid');expect(reads).toEqual([])
  })
  it('rejects stale references, changed identity, and structurally invalid documents', async () => {
    expect(await validate(contract, '0'.repeat(64))).toMatchObject({ status: 'unavailable' })
    expect(await validate({ ...contract, id: 'other' })).toMatchObject({ status: 'invalid', code: 'IDENTITY_CHANGE' })
    expect(await validate({ ...contract, schema: 'invalid' })).toMatchObject({ status: 'invalid', code: 'INVALID_SCHEMA_INSTANCE' })
  })
  it('rejects missing authorization before inspecting the candidate', async () => {
    expect(await validatePortCandidate(gateway, null, { port, baseHash: contractHash, documentJson: '{}' }, new AbortController().signal)).toMatchObject({ status: 'unavailable' })
  })
})
