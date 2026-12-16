import { describe, expect, it } from 'vitest'
import { decodePortView, inspectContract, candidateDiff } from '../src/client/contract-view.ts'
import { parsePortAddress } from '../src/client/address.ts'
const address = 'dsh-resource://dataos-port/d1/sales/p1/v1/' + 'a'.repeat(64) + '/out/' + 'b'.repeat(64)
const request = parsePortAddress(address)!
const contract = { kind: 'DataContract', id: 'c1', version: '1', apiVersion: 'v3.2.0', schema: [{ name: 'orders', properties: [{ name: 'amount', logicalType: 'number', quality: [{ type: 'sql' }] }] }] }
describe('native contract workspace', () => {
  it('projects nested fields and rules with original JSON pointers', () => {
    const view = inspectContract(contract)
    expect(view.fields[0]).toMatchObject({ name: 'amount', pointer: '/schema/0/properties/0' })
    expect(view.quality[0]?.pointer).toBe('/schema/0/properties/0/quality/0')
  })
  it('rejects a different port or a claim of data permission', async () => {
    const view = { kind: 'AUTHORIZED_PORT_VIEW', productRef: request.productRef, releaseHash: request.releaseHash, port: { id: 'other' }, contract, authorized: false, dataAccessGranted: false }
    expect(await decodePortView(JSON.stringify(view), request)).toBeUndefined()
    expect(await decodePortView(JSON.stringify({ ...view, port: { id: 'out' }, dataAccessGranted: true }), request)).toBeUndefined()
  })
  it('retains exact extension keys without prototype coercion and rejects tenant/domain mutations', () => {
    const base = {...contract,tenant:'tenant-a',domain:'sales'}
    expect(() => candidateDiff(base,{...base,tenant:'tenant-b'})).toThrow('IDENTITY_CHANGE')
    expect(() => candidateDiff(base,{...base,domain:'finance'})).toThrow('IDENTITY_CHANGE')
    const before = {...base, customProperties: JSON.parse('{"__proto__":"old","a/b~c":1}')}
    const after = {...base, customProperties: JSON.parse('{"__proto__":"new","a/b~c":2}')}
    expect(candidateDiff(before,after)).toEqual([
      {path:'/customProperties/__proto__',kind:'replace',before:'old',after:'new'},
      {path:'/customProperties/a~1b~0c',kind:'replace',before:1,after:2},
    ])
  })
  it('preserves immutable identity and produces exact candidate paths', () => {
    expect(candidateDiff(contract, { ...contract, description: 'new' })).toEqual([{ path: '/description', kind: 'add', after: 'new' }])
    expect(() => candidateDiff(contract, { ...contract, id: 'other' })).toThrow('IDENTITY_CHANGE')
  })
})
