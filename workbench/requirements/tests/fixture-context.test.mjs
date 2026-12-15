import test from 'node:test'
import assert from 'node:assert/strict'
import {createFixtureContext} from '../src/fixture-context.mjs'
test('synthetic context isolates role and tenant and returns conflicting semantic candidates',async()=>{
 const connector=createFixtureContext()
 const principal={tenantId:'local-fixture',actorId:'local-bp',roles:['DATA_BP'],projectIds:['local-project']}
 const input={kind:'SEMANTIC',tenantId:'local-fixture',principal,query:'renewal',limit:20}
 const rows=await connector.search(input)
 assert.deepEqual(rows.map(r=>r.id),['sales-renewal','finance-renewal'])
 assert.equal((await connector.search({...input,limit:1})).length,1)
 assert.deepEqual(await connector.search({...input,principal:{...principal,roles:['BUSINESS']}}),[])
 assert.deepEqual(await connector.search({...input,tenantId:'other'}),[])
 assert.deepEqual(await connector.search({...input,principal:{...principal,projectIds:[]}}),[])
 rows[0].summary='changed'
 assert.notEqual((await connector.search(input))[0].summary,'changed')
 const c=new AbortController();c.abort()
 await assert.rejects(connector.search({...input,signal:c.signal}),{name:'AbortError'})
})
