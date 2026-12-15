import test from 'node:test'
import assert from 'node:assert/strict'
import {projectDeliveryWork,projectResponsibilityReview} from '../src/delivery-work.mjs'
const baseline={components:[{id:'dataset',dependsOn:[],lifecycle:'CONTINUOUS',ownerRef:'domain:sales',reviewPolicy:'quarterly'},{id:'dashboard',dependsOn:['dataset'],lifecycle:'CONTINUOUS',ownerRef:'team:bi',reviewPolicy:'monthly'},{id:'export',dependsOn:[],lifecycle:'ONE_OFF',ownerRef:'team:ops'}],packages:[]}
const input={demand:{demandId:'d',revision:7,status:'BASELINED'},baseline,agreementHash:'h',states:[],verification:null,verificationCurrent:false}
test('work projection distinguishes runnable and blocked components and never grants authority',()=>{
 const p=projectDeliveryWork(input)
 assert.deepEqual(p.components.map(x=>[x.componentId,x.action,x.blockedBy]),[['dataset','HANDOFF',[]],['dashboard','WAIT_DEPENDENCIES',['dataset']],['export','HANDOFF',[]]])
 assert.equal(p.authorized,false)
 assert.ok(p.components.every(x=>!x.authorized))
 const states=[{componentId:'dataset',status:'INVALIDATED'}]
 assert.equal(projectDeliveryWork({...input,demand:{...input.demand,status:'HANDED_OFF'},states}).nextAction,'REPAIR')
})
test('long-term ownership review excludes one-off outputs and does not infer lack of value from requester departure',()=>{
 const r=projectResponsibilityReview(baseline)
 assert.deepEqual(r.items.map(x=>[x.componentId,x.ownerRef,x.reviewPolicy]),[['dataset','domain:sales','quarterly'],['dashboard','team:bi','monthly']])
 assert.equal(r.authorized,false)
 assert.equal(r.items[0].action,'REVIEW_RESPONSIBILITY')
 assert.equal(r.items[0].valueAssessment,'NOT_ASSESSED')
 assert.equal(projectResponsibilityReview({components:[{id:'legacy'}]}).items[0].action,'RESOLVE_OWNERSHIP_METADATA')
})
