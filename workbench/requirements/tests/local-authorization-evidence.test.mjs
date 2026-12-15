import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createLocalAuthorizationEvidence} from '../src/local-authorization-evidence.mjs'
import {createDeliveryAuthorization} from '../src/delivery-authorization.mjs'
import {nativeDocumentHash as hash} from '../src/native-contracts.mjs'
test('independent reviewed subject and artifact bytes are required before human authorization',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'auth-evidence-'))
 try{
  const path=join(dir,'reviews.json'),artifact=join(dir,'stock.json')
  writeFileSync(artifact,'{"stock":10}')
  const principal={tenantId:'t',actorId:'bp',roles:['DATA_BP'],projectIds:['p']}
  const subject={tenantId:'t',projectId:'p',demandId:'d',aggregateRevision:6,agreementHash:'a',component:{id:'stock'}}
  const subjectHash=hash(subject)
  const record={operation:'authorizeHandoff',tenantId:'t',projectId:'p',demandId:'d',subjectHash,reviewerId:'reviewer',evidenceRef:'review:1',checks:{sourcesCurrent:true,dependenciesReady:true},ownerRole:'DATA_OWNER',artifact:{path:'stock.json',contentHash:hash({stock:10})}}
  writeFileSync(path,JSON.stringify([record]))
  const providers=createLocalAuthorizationEvidence({path,artifactRoot:dir})
  const auth=createDeliveryAuthorization({principal,providers})
  const input={principal,subject,subjectHash}
  const request={demandId:'d',expectedRevision:6,agreementHash:'a',componentId:'stock',subjectHash,commandId:'c',idempotencyKey:'c',humanConfirmed:true}
  assert.equal(auth.gatewayOptions.authorizeHandoff(input),null)
  const proof=await auth.run('handoffComponent',request,()=>auth.gatewayOptions.authorizeHandoff(input))
  assert.equal(proof.evidenceRef,'review:1')
  assert.equal(proof.implementationRef,'local-json:'+record.artifact.contentHash)
  writeFileSync(artifact,'{"stock":14}')
  await assert.rejects(()=>auth.run('handoffComponent',request,()=>auth.gatewayOptions.authorizeHandoff(input)),/ARTIFACT_HASH_MISMATCH/)
  writeFileSync(artifact,'{"stock":10}')
  writeFileSync(path,JSON.stringify([{...record,reviewerId:'bp'}]))
  assert.equal(await auth.run('handoffComponent',request,()=>auth.gatewayOptions.authorizeHandoff(input)),null)
 }finally{rmSync(dir,{recursive:true,force:true})}
})
