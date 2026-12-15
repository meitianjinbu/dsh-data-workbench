import test from 'node:test'
import assert from 'node:assert/strict'
import {createEnterpriseContextAdapter} from '../src/enterprise-context-adapter.mjs'
const principal={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
const source={id:'stock',kind:'ASSET',revision:2,summary:'Stock table',locator:'catalog:stock:2',status:'ACTIVE',access:'ALLOW',tenantId:'t',projectId:'p',demandId:'d'}
const input={principal,demandId:'d',sourceId:'stock',sourceRevision:2}
test('adapter filters cross-project hits and binds profile, trial and independent verification to source version',async()=>{
 const adapter=createEnterpriseContextAdapter({search:async()=>[source,{...source,id:'secret',projectId:'other'}],resolve:async()=>source,profile:async({source})=>({sourceId:source.id,revision:source.revision,rowCount:5}),trial:async({source,rule})=>({sourceId:source.id,revision:source.revision,rule,value:4}),verify:async({source,candidate})=>({sourceId:source.id,revision:source.revision,locator:source.locator,rule:candidate.rule,access:'ALLOW',independent:true,method:'INDEPENDENT_CONTROL',outcome:'PASS'})})
 assert.equal((await adapter.connector.search({principal,demandId:'d',tenantId:'t',kind:'ASSET',query:'stock',limit:5})).length,1)
 assert.equal((await adapter.profileData(input)).rowCount,5)
 assert.equal((await adapter.trialData({...input,rule:'available-stock'})).value,4)
 assert.equal((await adapter.verifier({principal,demandId:'d',candidate:{sourceId:'stock',revision:2,locator:source.locator,rule:'available-stock'}})).outcome,'PASS')
 await assert.rejects(()=>adapter.profileData({...input,sourceRevision:1}),/SOURCE_SCOPE_MISMATCH/)
 await assert.rejects(()=>adapter.profileData({...input,demandId:'other'}),/SOURCE_SCOPE_MISMATCH/)
 await assert.rejects(()=>adapter.trialData({...input,rule:'SELECT * FROM stock'}),/INVALID_RULE/)
})
