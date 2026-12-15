import test from 'node:test'
import assert from 'node:assert/strict'
import {createSqliteDemandStore} from '../src/sqlite-commands.mjs'
import {createSqliteReviewGateway} from '../src/sqlite-gateway.mjs'
import {createHostOperations} from '../src/host-operations.mjs'
const business={tenantId:'t',actorId:'b',roles:['BUSINESS'],projectIds:['p']}
const bp={...business,actorId:'bp',roles:['DATA_BP']}
const other={...bp,actorId:'other'}
test('demand inbox exposes only own or assigned work; unassigned queue has minimal metadata',()=>{
 const s=createSqliteDemandStore(':memory:')
 try{
  const submit=(p,id)=>s.submit(p,{demandId:id,commandId:id,idempotencyKey:id,payload:{title:id,projectId:p.projectIds[0],intake:{message:'private '+id,sourceRefs:[],attachments:[]}}})
  submit(business,'a');submit(business,'b');submit({...business,actorId:'other-business'},'c')
  submit({...business,projectIds:['other-project']},'d')
  submit({...business,tenantId:'other-tenant'},'e')
  s.advance(bp,{demandId:'a',commandId:'claim-a',idempotencyKey:'claim-a',expectedRevision:1,payload:{next:'ANALYZING'}})
  assert.deepEqual(s.listDemandTasks(business,{limit:10}).items.map(x=>x.demandId),['a','b'])
  assert.deepEqual(s.listDemandTasks(bp,{limit:10}).items.map(x=>x.demandId),['a','b','c'])
  assert.deepEqual(s.listDemandTasks(other,{limit:10}).items.map(x=>x.demandId),['b','c'])
  const item=s.listDemandTasks(bp,{after:'a',limit:1}).items[0]
  assert.deepEqual(item,{demandId:'b',projectId:'p',title:'b',status:'DRAFT',revision:1,action:'CLAIM'})
  assert.equal(s.listDemandTasks(bp,{after:'a',limit:1}).nextCursor,'b')
  assert.equal(s.listDemandTasks(bp,{after:'b',limit:1}).nextCursor,null)
  assert.throws(()=>s.get(bp,'b'),e=>e.code==='FORBIDDEN')
  assert.throws(()=>s.listDemandTasks({...bp,roles:['DATA_OWNER']},{}),e=>e.code==='FORBIDDEN')
  assert.throws(()=>s.listDemandTasks(bp,{limit:1000}),e=>e.code==='INVALID_INPUT')
 }finally{s.close()}
})
test('trusted gateway and host expose read-only inbox with no supplied identity',async()=>{
 const cap={}
 const g=createSqliteReviewGateway({path:':memory:',authenticate:c=>c===cap?business:null})
 try{
  const host=createHostOperations({gateway:g,context:cap,role:'BUSINESS',projectId:'p'})
  await host.submit({message:'One request',requestId:'r'})
  assert.deepEqual((await host.listDemandTasks({})).items.map(x=>x.demandId),['r'])
  await assert.rejects(()=>host.listDemandTasks({tenantId:'other'}),e=>e.code==='INVALID_INPUT')
  await assert.rejects(()=>g.listDemandTasks({},{}),e=>e.code==='UNAUTHENTICATED')
 }finally{g.close()}
})
