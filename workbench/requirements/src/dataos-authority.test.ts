import { describe, expect, it } from 'vitest'
import { createDataOSAuthority } from './dataos-authority.ts'
import {createSqliteReviewGateway} from './sqlite-gateway.mjs'
import {seedFixtureNativeProducts} from './fixture-native-products.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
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

it('keeps trusted domain ownership independent of project leases; denies forged context and revoked domain claims',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'dataos-owner-authority-')),path=join(dir,'db.sqlite')
 seedFixtureNativeProducts(path)
 const authority=createDataOSAuthority(authenticate=>createSqliteReviewGateway({path,authenticate}))
 const peer={signal:new AbortController().signal}
 try{
  const principal={tenantId:'local-fixture',actorId:'owner',roles:['DATA_OWNER'],domainIds:['sales']}
  authority.bind(peer,principal,Date.now()+60_000)
  // The grant is a snapshot of trusted input, not a live mutable array.
  principal.domainIds.splice(0,1,'finance')
  const lease=authority.lease(peer)
  if(!lease)throw Error('missing owner lease')
  const current=authority.principalForContext(lease.context)
  expect(current?.domainIds).toEqual(['sales'])
  expect(Object.isFrozen(current?.domainIds)).toBe(true)
  const inventory=await authority.gateway.listOwnedNativeRevisions(lease.context,{domainId:'sales'})
  expect(inventory).toMatchObject({authorized:false,dataAccessGranted:false,items:[
   {ref:{kind:'DataContract',id:'fixture-renewal-contract'},publication:{status:'NOT_APPLICABLE'}},
   {ref:{kind:'DataProduct',id:'fixture-renewal-product'},publication:{status:'PUBLISHED'}}
  ]})
  const product=inventory.items.find(item=>item.ref.kind==='DataProduct')
  if(!product)throw Error('missing fixture product')
  expect(await authority.gateway.readOwnedNativeRevision(lease.context,product.ref)).toMatchObject({authorized:false,dataAccessGranted:false,publication:product.publication})
  await expect(authority.gateway.listOwnedNativeRevisions(principal,{domainId:'sales'})).rejects.toMatchObject({code:'UNAUTHENTICATED'})
  authority.bind(peer,principal,Date.now()+60_000)
  expect(lease.signal.aborted).toBe(true)
  await expect(authority.gateway.readOwnedNativeRevision(lease.context,product.ref)).rejects.toMatchObject({code:'UNAUTHENTICATED'})
  const replacement=authority.lease(peer)
  if(!replacement)throw Error('missing replacement lease')
  await expect(authority.gateway.listOwnedNativeRevisions(replacement.context,{domainId:'sales'})).rejects.toMatchObject({code:'FORBIDDEN'})
  const malformed={...principal,domainIds:['sales',' ']}
  expect(()=>authority.bind(peer,malformed,Date.now()+60_000)).toThrow('FORBIDDEN')
 }finally{
  authority.close()
  authority.gateway.close()
  rmSync(dir,{recursive:true,force:true})
 }
})
