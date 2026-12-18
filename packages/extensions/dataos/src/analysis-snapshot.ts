import type {AnalysisSnapshot,AssignedWork} from './types.ts'
import {decodeContractCatalog} from './contract-catalog.ts'
import {decodeDeliverySnapshot,decodeVerificationHistory} from './delivery-snapshot.ts'
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const text=(v:unknown,max=512):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=max
const rev=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0
/** Single projection for wire validation; extra fields are never carried. */
export function decodeAnalysisSnapshot(v:unknown,work:AssignedWork):AnalysisSnapshot|undefined{
 if(!record(v)||v.demandId!==work.demandId||v.projectId!==work.projectId||v.sessionId!==work.sessionId||v.revision!==work.revision||v.authorized!==false||typeof v.hasMore!=='boolean')return undefined
 if(v.demandStatus!==undefined&&v.demandStatus!==work.status)return undefined
 const catalog=decodeContractCatalog(v.contractCatalog,work)
 if(v.contractCatalog!==undefined&&!catalog)return undefined
 const delivery=decodeDeliverySnapshot(v.deliverySnapshot,work.demandId)
 const history=decodeVerificationHistory(v.verificationHistory,work.demandId)
 if(v.deliverySnapshot!==undefined&&(!delivery||delivery.aggregateRevision!==work.revision))return undefined
 if(v.verificationHistory!==undefined&&!history)return undefined
 let intent:AnalysisSnapshot['intent']=null
 if(v.intent!==null){
  const i=v.intent
  if(!record(i)||!text(i.goal,8000)||!rev(i.revision)||!Array.isArray(i.scenarios)||i.scenarios.length>20||!i.scenarios.every(s=>text(s,4000)))return undefined
  intent={goal:i.goal,revision:i.revision,scenarios:[...i.scenarios]}
 }
 if(!Array.isArray(v.issues)||v.issues.length>25||!Array.isArray(v.collaboration)||v.collaboration.length>25)return undefined
 const issues:AnalysisSnapshot['issues']=[],collaboration:AnalysisSnapshot['collaboration']=[],ids=new Set<string>(),requests=new Set<string>()
 for(const i of v.issues){
  if(!record(i)||!text(i.id)||ids.has(i.id)||!text(i.question,4000)||!text(i.status,64)||typeof i.stale!=='boolean'||typeof i.hasMoreEvidence!=='boolean'||!Array.isArray(i.evidence)||i.evidence.length>20)return undefined
  ids.add(i.id)
  const evidence:AnalysisSnapshot['issues'][number]['evidence']=[],eids=new Set<string>()
  for(const e of i.evidence){
   if(!record(e)||!text(e.evidenceId)||eids.has(e.evidenceId)||!text(e.sourceId)||!rev(e.revision)||!(e.outcome==='PASS'||e.outcome==='FAIL'))return undefined
   eids.add(e.evidenceId);evidence.push({evidenceId:e.evidenceId,sourceId:e.sourceId,revision:e.revision,outcome:e.outcome})
  }
  issues.push({id:i.id,question:i.question,status:i.status,stale:i.stale,evidence,hasMoreEvidence:i.hasMoreEvidence})
 }
 for(const q of v.collaboration){
  if(!record(q)||!text(q.id)||requests.has(q.id)||!text(q.question,4000)||!text(q.status,64)||typeof q.stale!=='boolean'||!Array.isArray(q.issueIds)||q.issueIds.length>25||!q.issueIds.every(id=>text(id)))return undefined
  requests.add(q.id);collaboration.push({id:q.id,question:q.question,status:q.status,stale:q.stale,issueIds:[...q.issueIds]})
 }
 let execution:AnalysisSnapshot['execution']
 if(v.execution!==undefined){
  if(work.sessionId===null)return undefined
  const e=v.execution
  if(!record(e)||!(e.agent==='running'||e.agent==='idle'||e.agent==='not-authorized'||e.agent==='unavailable')||!(e.resume==='pending'||e.resume==='empty'||e.resume==='unavailable'))return undefined
  execution={agent:e.agent,resume:e.resume}
 }
 return {...(catalog?{contractCatalog:catalog}:{}),...(execution?{execution}:{}),...(v.demandStatus===undefined?{}:{demandStatus:work.status}),...(delivery?{deliverySnapshot:delivery}:{}),...(history?{verificationHistory:history}:{}),demandId:work.demandId,projectId:work.projectId,sessionId:work.sessionId,revision:work.revision,intent,issues,collaboration,hasMore:v.hasMore,authorized:false}
}
