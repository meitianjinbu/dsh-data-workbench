import {describe,it,expect} from 'vitest'
import {deliveryJourney} from '../src/client/delivery-journey.ts'
import {decodeAnalysisSnapshot} from '../src/analysis-snapshot.ts'
import type {AnalysisSnapshot,AssignedWork,DemandDeliverySnapshot,DemandVerificationHistory} from '../src/types.ts'
const work:AssignedWork={demandId:'d',projectId:'p',title:'需求',status:'HANDED_OFF',revision:9,sessionId:null}
const snapshot:DemandDeliverySnapshot={demandId:'d',scope:'DEMAND_DELIVERY_SNAPSHOT',aggregateRevision:9,agreementRevision:2,agreementHash:'a'.repeat(64),components:[{id:'metric',state:'HANDED_OFF'},{id:'bi',state:'INVALIDATED'}],hasMore:false,authorized:false}
const history:DemandVerificationHistory={demandId:'d',scope:'DEMAND_HISTORY',records:[{revision:2,agreementHash:'b'.repeat(64),componentStatus:'PASS',consumptionStatus:'PASS'},{revision:1,agreementHash:snapshot.agreementHash,componentStatus:'PASS',consumptionStatus:'FAIL'}],hasMore:false,authorized:false}
const base:AnalysisSnapshot={demandId:'d',projectId:'p',sessionId:null,revision:9,authorized:false,hasMore:false,intent:null,issues:[],collaboration:[]}
describe('domain lifecycle is evidence-backed, not a guessed progress bar',()=>{
 it('keeps old agreements separate and prioritizes invalidations',()=>{
  const journey=deliveryJourney({...base,demandStatus:'HANDED_OFF',deliverySnapshot:snapshot,verificationHistory:history})
  expect(journey.stages.map(s=>s.id)).toEqual(['analysis','baseline','handoff','verification','fulfillment'])
  expect(journey.stages.find(s=>s.id==='handoff')).toMatchObject({tone:'warning',value:'1 待修复'})
  expect(journey.stages.find(s=>s.id==='verification')).toMatchObject({tone:'warning',value:'本基线历史未通过'})
  expect(journey.stages.find(s=>s.id==='fulfillment')?.value).toBe('未交付')
  expect(journey.matchingVerification?.revision).toBe(1)
 })
 it('does not interpret a partial listing, unknown state or historical PASS as completion',()=>{
  const noEvidence=deliveryJourney({...base,demandStatus:'BASELINED'})
  expect(noEvidence.stages.find(s=>s.id==='baseline')?.value).toBe('证据不可用')
  const partial=deliveryJourney({...base,demandStatus:'HANDED_OFF',deliverySnapshot:{...snapshot,hasMore:true,components:[snapshot.components[0]!]},verificationHistory:{...history,records:[{...history.records[0]!,agreementHash:snapshot.agreementHash}]}})
  expect(partial.stages.find(s=>s.id==='handoff')?.value).toBe('已显示 1 项交接')
  expect(partial.stages.find(s=>s.id==='verification')?.value).toBe('本基线历史通过')
  expect(partial.stages.find(s=>s.id==='fulfillment')?.value).toBe('未交付')
  expect(deliveryJourney({...base,demandStatus:'ANALYZING'}).stages.find(s=>s.id==='baseline')?.value).toBe('尚未基线化')
 })
 it('rejects cross-demand, stale revision and forged phase fields at the wire boundary',()=>{
  const valid={...base,demandStatus:work.status,deliverySnapshot:snapshot,verificationHistory:history}
  expect(decodeAnalysisSnapshot(valid,work)).toEqual(valid)
  expect(decodeAnalysisSnapshot({...valid,demandStatus:'FULFILLED'},work)).toBeUndefined()
  expect(decodeAnalysisSnapshot({...valid,deliverySnapshot:{...snapshot,aggregateRevision:8}},work)).toBeUndefined()
  expect(decodeAnalysisSnapshot({...valid,deliverySnapshot:{...snapshot,demandId:'foreign'}},work)).toBeUndefined()
  expect(decodeAnalysisSnapshot({...valid,verificationHistory:{...history,demandId:'foreign'}},work)).toBeUndefined()
 })
})

it('decodes only bounded diagnostics consistent with observed outcomes and rejects forged repair binding',()=>{
 const diagnostics={missingRows:1,unexpectedRows:1,valueMismatches:0,componentResults:[{componentId:'bi',status:'PASS' as const}],hasMoreComponents:false}
 const detailed={...base,demandStatus:work.status,deliverySnapshot:{...snapshot,components:[{id:'bi',state:'INVALIDATED' as const,repairContext:{verificationRevision:1,reason:'Wrong month filter'}}]},verificationHistory:{...history,records:[history.records[0]!,{...history.records[1]!,diagnostics}]}}
 expect(decodeAnalysisSnapshot(detailed,work)).toEqual(detailed)
 const wrongCount={...detailed,verificationHistory:{...detailed.verificationHistory,records:[history.records[0]!,{...history.records[1]!,diagnostics:{...diagnostics,missingRows:0,unexpectedRows:0}}]}}
 expect(decodeAnalysisSnapshot(wrongCount,work)).toBeUndefined()
 const wrongState={...detailed,deliverySnapshot:{...detailed.deliverySnapshot,components:[{...detailed.deliverySnapshot.components[0]!,state:'HANDED_OFF'}]}}
 expect(decodeAnalysisSnapshot(wrongState,work)).toBeUndefined()
 const duplicate={...detailed,verificationHistory:{...detailed.verificationHistory,records:[history.records[0]!,{...history.records[1]!,diagnostics:{...diagnostics,componentResults:[...diagnostics.componentResults,...diagnostics.componentResults]}}]}}
 expect(decodeAnalysisSnapshot(duplicate,work)).toBeUndefined()
})
