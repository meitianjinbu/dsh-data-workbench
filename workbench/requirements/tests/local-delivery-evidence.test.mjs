import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createLocalDeliveryEvidence} from '../src/local-delivery-evidence.mjs'
import {nativeDocumentHash as hash} from '../src/native-contracts.mjs'
import {compareAgreementConsumption} from '../src/consumption-verification.mjs'
test('separately stored inventory output and control are checked against the exact handoff state',()=>{
 const dir=mkdtempSync(join(tmpdir(),'delivery-evidence-'))
 try{
 const paths={controls:join(dir,'controls.json'),outputs:join(dir,'outputs.json')}
 const principal={tenantId:'t',actorId:'bp',projectIds:['p'],roles:['DATA_BP']}
 const baseline={components:[{id:'data',consumptionRefs:['stock']}],formalAgreement:{consumptionRequirements:[{id:'stock'}]}}
 const currentComponents=[{componentId:'data',status:'HANDED_OFF',handoff:{subjectHash:'h'},repair:null}]
 const subject={tenantId:'t',projectId:'p',demandId:'d',agreementHash:'a',baseline,currentComponents}
 const scope={tenantId:'t',projectId:'p',demandId:'d',agreementHash:'a'}
 const expected=[{sku:'A',qty:10}],actual=[{sku:'A',qty:14}]
 const controls={...scope,scenarios:[{consumptionId:'stock',keys:['sku'],rows:expected,contentHash:hash(expected),evidenceRef:'control:stock'}]}
 const outputs={...scope,componentStateHash:hash(currentComponents),componentResults:[{componentId:'data',componentStateHash:hash(currentComponents[0]),checks:[{id:'schema',status:'PASS',evidenceRef:'check:schema'}]}],scenarios:[{consumptionId:'stock',rows:actual,contentHash:hash(actual),evidenceRef:'output:stock'}]}
 writeFileSync(paths.controls,JSON.stringify([controls]));writeFileSync(paths.outputs,JSON.stringify([outputs]))
 const provider=createLocalDeliveryEvidence(paths)
 const input={principal,subject,subjectHash:'subject'}
 const first=provider.verifyConsumption(input)
 assert.equal(compareAgreementConsumption(baseline,first).consumptionStatus,'FAIL')
 assert.equal(first.componentResults[0].status,'PASS')
 const repaired=structuredClone(currentComponents);repaired[0].repair={subjectHash:'new'}
 assert.throws(()=>provider.verifyConsumption({...input,subject:{...subject,currentComponents:repaired}}),/STALE_DELIVERY_EVIDENCE/)
 outputs.componentStateHash=hash(repaired);outputs.componentResults[0].componentStateHash=hash(repaired[0]);outputs.scenarios[0].rows=expected;outputs.scenarios[0].contentHash=hash(expected)
 writeFileSync(paths.outputs,JSON.stringify([outputs]))
 assert.equal(compareAgreementConsumption(baseline,provider.verifyConsumption({...input,subject:{...subject,currentComponents:repaired}})).consumptionStatus,'PASS')
 outputs.scenarios[0].rows=actual;writeFileSync(paths.outputs,JSON.stringify([outputs]))
 assert.throws(()=>provider.verifyConsumption({...input,subject:{...subject,currentComponents:repaired}}),/SOURCE_HASH_MISMATCH/)
 assert.throws(()=>provider.verifyConsumption({...input,principal:{...principal,projectIds:[]}}),/FORBIDDEN/)
 }finally{rmSync(dir,{recursive:true,force:true})}
})
