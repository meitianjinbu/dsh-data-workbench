import type {HostReviewGateway} from './domain-gateway.ts'
import type {WorkListFrame} from '../../../packages/extensions/dataos/src/types.ts'
import {decodeAnalysisSnapshot} from '../../../packages/extensions/dataos/src/analysis-snapshot.ts'

type Gateway=Pick<HostReviewGateway,'listAssignedWork'|'loadDemandState'>
const unavailable:WorkListFrame={status:'unavailable'}
function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v)}
export async function readAnalysisFrame(gateway:Gateway,context:unknown,sessionId:string,signal:AbortSignal):Promise<WorkListFrame>{
 try{
  signal.throwIfAborted()
  const roster=await gateway.listAssignedWork(context,sessionId)
  signal.throwIfAborted()
  if(roster.status!=='available'||roster.hasMore||roster.items.length!==1)return unavailable
  const work=roster.items[0]
  if(!work||work.sessionId!==sessionId)return unavailable
  const raw:unknown=await gateway.loadDemandState(context,{demandId:work.demandId})
  signal.throwIfAborted()
  if(!record(raw)||raw.authorized!==false||!record(raw.demand)||raw.demand.demandId!==work.demandId||raw.demand.projectId!==work.projectId||raw.demand.revision!==work.revision||!Array.isArray(raw.issues)||!Array.isArray(raw.collaboration))return unavailable
  const intent=raw.intent
  if(intent!==null&&(!record(intent)||!Array.isArray(intent.consumptionRequirements)))return unavailable
  const projectedIntent=intent===null?null:{goal:intent.goal,revision:intent.revision,scenarios:(intent.consumptionRequirements as unknown[]).slice(0,20).map(x=>record(x)?x.scenario:undefined)}
  let hasMore=raw.issues.length>25||raw.collaboration.length>25||(intent!==null&&(intent.consumptionRequirements as unknown[]).length>20)
  const issues=raw.issues.slice(0,25).map(i=>{
   if(!record(i)||!Array.isArray(i.evidence))return null
   // Prefer counterevidence rather than hiding it at the end of a bounded view.
   const evidence=[...i.evidence].sort((a,b)=>Number(record(b)&&b.outcome==='FAIL')-Number(record(a)&&a.outcome==='FAIL'))
   if(evidence.length>20)hasMore=true
   return {id:i.id,question:i.question,status:i.status,stale:i.stale,evidence:evidence.slice(0,20),hasMoreEvidence:evidence.length>20}
  })
  const collaboration=raw.collaboration.slice(0,25).map(q=>record(q)?{id:q.id,question:q.question,status:q.status,stale:q.stale,issueIds:q.issueIds}:null)
  const analysis=decodeAnalysisSnapshot({demandId:work.demandId,projectId:work.projectId,sessionId,revision:work.revision,intent:projectedIntent,issues,collaboration,hasMore,authorized:false},work)
  if(!analysis)return unavailable
  const after=await gateway.listAssignedWork(context,sessionId)
  signal.throwIfAborted()
  const latest=after.items[0]
  if(after.hasMore||after.items.length!==1||!latest||latest.sessionId!==sessionId||latest.demandId!==work.demandId||latest.projectId!==work.projectId||latest.revision!==work.revision)return unavailable
  return {status:'available',items:[work],hasMore:false,analysis}
 }catch{return unavailable}
}
