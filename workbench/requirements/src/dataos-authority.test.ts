import { describe, expect, it } from 'vitest'
import { createDataOSAuthority } from './dataos-authority.ts'
function setup() {
  const authority = createDataOSAuthority(authenticate => ({
    resolveDemandProductPort: async (context:unknown,_request:unknown) => authenticate(context),
  }))
  const peer = { signal: new AbortController().signal }
  const principal = { tenantId: 't', actorId: 'bp', roles: ['DATA_BP'], projectIds: ['p'] }
  return { authority, peer, principal }
}
describe('DataOS Host authority', () => {
  it('preserves the exact injected capability type and never grants identity without a lease',async()=>{
    const supplied={resolveDemandProductPort:async()=>null,probe:async()=>42}
    const authority=createDataOSAuthority(()=>supplied)
    expect(authority.gateway).toBe(supplied)
    expect(await authority.gateway.probe()).toBe(42)
    expect(authority.lease({signal:new AbortController().signal})).toBeUndefined()
    authority.close()
  })
  it('does not treat owner or arbitrary client context as identity', async () => {
    const { authority, peer, principal } = setup()
    expect(authority.lease(peer)).toBeUndefined()
    expect(await authority.gateway.resolveDemandProductPort(principal, {})).toBeNull()
    authority.close()
  })
  it('binds only an explicit host peer, invalidates old leases, and revokes credentials', async () => {
    const { authority, peer, principal } = setup()
    const revoke = authority.bind(peer, principal, Date.now() + 60_000)
    const first = authority.lease(peer)
    if (!first) throw Error('missing lease')
    expect(await authority.gateway.resolveDemandProductPort(first.context, {})).toEqual(principal)
    expect(authority.lease({ ...peer })).toBeUndefined()
    authority.invalidate()
    expect(first.signal.aborted).toBe(true)
    expect(await authority.gateway.resolveDemandProductPort(first.context, {})).toBeNull()
    const next = authority.lease(peer)
    if (!next) throw Error('missing renewed lease')
    revoke()
    expect(next.signal.aborted).toBe(true)
    expect(await authority.gateway.resolveDemandProductPort(next.context, {})).toBeNull()
    authority.close()
  })
  it('denies expired identity and closes every lease', () => {
    const { authority, peer, principal } = setup()
    expect(() => authority.bind(peer, principal, Date.now() - 1)).toThrow()
    authority.bind(peer, principal, Date.now() + 60_000)
    const lease = authority.lease(peer)
    authority.close()
    expect(lease?.signal.aborted).toBe(true)
    expect(authority.lease(peer)).toBeUndefined()
  })
})
