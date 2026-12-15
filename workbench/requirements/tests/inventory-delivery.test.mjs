import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createSqliteReviewGateway} from '../src/sqlite-gateway.mjs'
import {buildInventoryDataset,buildInventoryDashboard,publishInventoryArtifact,readInventoryArtifact} from '../src/inventory-delivery.mjs'
import {nativeDocumentHash as hash} from '../src/native-contracts.mjs'
import {createLocalAuthorizationEvidence} from '../src/local-authorization-evidence.mjs'
import {createLocalDeliveryEvidence} from '../src/local-delivery-evidence.mjs'
const movements=[{eventId:'e1',sku:'A',warehouse:'W1',quantity:12,status:'POSTED'},{eventId:'e2',sku:'A',warehouse:'W1',quantity:-2,status:'POSTED'},{eventId:'e3',sku:'B',warehouse:'W2',quantity:4,status:'POSTED'},{eventId:'e4',sku:'B',warehouse:'W2',quantity:7,status:'CANCELLED'}]
test('inventory build is deterministic, excludes cancelled movements and rejects duplicate event IDs',()=>{
 assert.deepEqual(buildInventoryDataset(movements),[{sku:'A',warehouse:'W1',quantity:10},{sku:'B',warehouse:'W2',quantity:4}])
 assert.deepEqual(buildInventoryDataset([...movements].reverse()),buildInventoryDataset(movements))
 assert.throws(()=>buildInventoryDataset([...movements,movements[0]]),/DUPLICATE_EVENT/)
 assert.deepEqual(buildInventoryDashboard(buildInventoryDataset(movements),{warehouse:'W1'}),[{sku:'A',quantity:10}])
})
test('inventory: local materialized dataset and dashboard, failed filter, repair and persisted fulfillment',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'inventory-delivery-')),path=join(dir,'requirements.db')
 const reviews=join(dir,'reviews.json'),controls=join(dir,'controls.json'),outputs=join(dir,'outputs.json')
 for(const file of [reviews,controls,outputs])writeFileSync(file,'[]')
 const authorization=createLocalAuthorizationEvidence({path:reviews,artifactRoot:dir})
 const localEvidence=createLocalDeliveryEvidence({controls,outputs})
 const business={tenantId:'t',actorId:'business',roles:['BUSINESS'],projectIds:['p']}
 const bp={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
 const proof=(provider,input)=>{const value=authorization[provider](input);return value&&{...value,actorId:bp.actorId,authorizationId:'test:'+input.subjectHash,humanConfirmed:true}}
 const config={path,authenticate:async c=>c,...Object.fromEntries(['authorizeBaseline','authorizeHandoff','authorizeRepair','authorizeFulfillment'].map(k=>[k,input=>proof(k,input)])),verifyConsumption:localEvidence.verifyConsumption,assessImpact:({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,evidenceRef:'independent-filter-review',impacts:[{componentId:'dashboard',reason:'Incorrect warehouse filter'}]})}
 let gateway=createSqliteReviewGateway(config)
 const command=(id,expectedRevision,extra={})=>({demandId:'stock-1',commandId:id,idempotencyKey:id,expectedRevision,...extra})
 const scope={tenantId:'t',projectId:'p',demandId:'stock-1'}
 const record=(operation,preview,checks,extra={})=>{const records=JSON.parse(readFileSync(reviews,'utf8'));records.push({operation,...scope,subjectHash:preview.subjectHash,reviewerId:'independent-reviewer',evidenceRef:'test-review:'+operation,checks,...extra});writeFileSync(reviews,JSON.stringify(records))}
 const expected=[{sku:'A',quantity:10}]
 try{
 await gateway.submitDemand(business,command('submit',0,{title:'Warehouse inventory',projectId:'p',intake:{message:'Available inventory by SKU for W1',sourceRefs:[],attachments:[]}}))
 await gateway.advanceDemand(bp,command('claim',1,{next:'ANALYZING'}))
 const intent=await gateway.saveIntentDraft(bp,command('intent',2,{intent:{goal:'Available inventory for W1',consumptionRequirements:[{scenario:'Warehouse W1 dashboard'}]}}))
 await gateway.saveAgreementDraft(bp,command('draft',3,{intentRevision:intent.revision,intentHash:intent.contentHash,components:[{id:'data',type:'DATASET',action:'CREATE',workScope:'DEVELOPMENT',specification:{grain:'sku,warehouse',status:'POSTED'}},{id:'dashboard',type:'BI_DASHBOARD',action:'CREATE',workScope:'DEVELOPMENT',specification:{warehouse:'W1'}}]}))
 await gateway.advanceDemand(bp,command('review',4,{next:'READY_FOR_REVIEW'}))
 const preview=await gateway.prepareAgreementBaseline(bp,{demandId:'stock-1',draftRevision:1})
 record('authorizeBaseline',preview,{sourcesCurrent:true,specificationValidated:true,referencesResolved:true})
 const baseline=await gateway.baselineAgreement(bp,command('baseline',5,{draftRevision:1,subjectHash:preview.subjectHash}))
 const agreementHash=baseline.contentHash,ref={agreementHash}
 const dataset=publishInventoryArtifact({root:dir,scope:{...scope,agreementHash},componentId:'data',rows:buildInventoryDataset(movements)})
 const wrong=publishInventoryArtifact({root:dir,scope:{...scope,agreementHash},componentId:'dashboard',rows:buildInventoryDashboard(readInventoryArtifact(dir,dataset),{warehouse:'W2'})})
 for(const [componentId,artifact,revision] of [['data',dataset,6],['dashboard',wrong,7]]){
  const req=command('handoff-'+componentId,revision,{...ref,componentId})
  const p=await gateway.prepareHandoffComponent(bp,req)
  record('authorizeHandoff',p,{sourcesCurrent:true,dependenciesReady:true},{ownerRole:'DATA_OWNER',artifact})
  await gateway.handoffComponent(bp,req)
 }
 writeFileSync(controls,JSON.stringify([{...scope,...ref,scenarios:[{consumptionId:'legacy',keys:['sku'],rows:expected,contentHash:hash(expected),evidenceRef:'independent-stock-control'}]}]))
 async function output(artifact){
  const states=await gateway.getComponentState(bp,{demandId:'stock-1'})
  const rows=readInventoryArtifact(dir,artifact)
  writeFileSync(outputs,JSON.stringify([{...scope,...ref,componentStateHash:hash(states),componentResults:states.map(s=>({componentId:s.componentId,componentStateHash:hash(s),checks:[{id:'schema',status:'PASS',evidenceRef:'schema-check:'+s.componentId}]})),scenarios:[{consumptionId:'legacy',rows,contentHash:hash(rows),evidenceRef:'materialized:'+artifact.contentHash}]}]))
 }
 await output(wrong)
 const first=await gateway.recordConsumptionVerification(bp,command('verify1',8,ref))
 assert.equal(first.consumptionStatus,'FAIL')
 await gateway.invalidateComponents(bp,command('invalidate',9,{...ref,verificationRevision:1}))
 gateway.close();gateway=createSqliteReviewGateway(config)
 const states=await gateway.getComponentState(bp,{demandId:'stock-1'})
 assert.equal(states.find(s=>s.componentId==='data').status,'HANDED_OFF')
 assert.equal(states.find(s=>s.componentId==='dashboard').status,'INVALIDATED')
 const repaired=publishInventoryArtifact({root:dir,scope:{...scope,agreementHash},componentId:'dashboard',rows:buildInventoryDashboard(readInventoryArtifact(dir,dataset),{warehouse:'W1'})})
 const req=command('repair',10,{...ref,componentId:'dashboard',verificationRevision:1})
 const rp=await gateway.prepareRehandoffComponent(bp,req)
 record('authorizeRepair',rp,{sourcesCurrent:true,dependenciesReady:true},{artifact:repaired})
 await gateway.rehandoffComponent(bp,req)
 await output(repaired)
 const second=await gateway.recordConsumptionVerification(bp,command('verify2',11,ref))
 assert.equal(second.consumptionStatus,'PASS')
 const final=command('fulfill',12,{...ref,verificationRevision:2})
 const fp=await gateway.prepareFulfillment(bp,final)
 record('authorizeFulfillment',fp,{sourcesCurrent:true})
 const fulfilled=await gateway.fulfillDemand(bp,final)
 gateway.close();gateway=createSqliteReviewGateway(config)
 assert.deepEqual(await gateway.getFulfillment(business,{demandId:'stock-1'}),fulfilled)
 }finally{gateway.close();rmSync(dir,{recursive:true,force:true})}
})
