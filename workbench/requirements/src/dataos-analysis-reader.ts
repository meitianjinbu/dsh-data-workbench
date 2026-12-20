import {decodeGovernanceReference,resolveGovernanceReference} from '../../../packages/extensions/dataos/src/governance-reference.ts'
import type {HostReviewGateway,DemandEvidenceGateway} from './domain-gateway.ts'
import type {AssignedWork,ContractCatalog,ExecutionSnapshot,WorkListFrame,WorkSelector} from '../../../packages/extensions/dataos/src/types.ts'
import {contractCatalogLimit,decodeContractCatalog} from '../../../packages/extensions/dataos/src/contract-catalog.ts'
import {decodeAnalysisSnapshot} from '../../../packages/extensions/dataos/src/analysis-snapshot.ts'

import {readDemandDeliverySnapshot,readDemandVerificationHistory} from './dataos-demand-evidence.ts'

type Gateway=Pick<HostReviewGateway,'listAssignedWork'|'loadDemandState'|'pendingResumeEvents'|'discoverDemandProducts'>&DemandEvidenceGateway
/** Only the trusted runtime can inspect its active grant. Never a wire capability. */
export interface ExecutionReader{
 inspect(context:unknown,work:AssignedWork,signal:AbortSignal):Promise<ExecutionSnapshot['agent']>
}
async function executionSnapshot(gateway:Gateway,context:unknown,work:AssignedWork,signal:AbortSignal,reader?:ExecutionReader):Promise<ExecutionSnapshot>{
 let resume:ExecutionSnapshot['resume']='unavailable'
 let agent:ExecutionSnapshot['agent']='unavailable'
 if(gateway.pendingResumeEvents){
  try{
   const events=await gateway.pendingResumeEvents(context,{demandId:work.demandId,limit:1})
   if(Array.isArray(events)&&events.length<=1&&events.every(e=>e.demandId===work.demandId&&e.sessionId===work.sessionId))resume=events.length?'pending':'empty'
  }catch{/* separate durable observation unavailable */}
 }
 signal.throwIfAborted()
 if(reader){
  try{agent=await reader.inspect(context,work,signal)}catch{/* separate runtime observation unavailable */}
 }
 signal.throwIfAborted()
 return {agent,resume}
}
const unavailable:WorkListFrame={status:'unavailable'}
function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v)}
async function readContractCatalog(gateway:Gateway,context:unknown,work:AssignedWork,signal:AbortSignal):Promise<ContractCatalog|undefined>{
 if(!gateway.discoverDemandProducts)return undefined
 const scope={projectId:work.projectId,demandId:work.demandId,authorized:false as const}
 const denied:ContractCatalog={...scope,status:'unavailable'}
 try{
  const raw=await gateway.discoverDemandProducts(context,{demandId:work.demandId,limit:21})
  signal.throwIfAborted()
  if(!Array.isArray(raw)||raw.length>21)return denied
  const items:unknown[]=[]
  let hasMore=raw.length>20
  for(const product of raw.slice(0,20)){
   if(!record(product)||product.authorized!==false||product.dataAccessGranted!==false||!Array.isArray(product.outputPorts))return denied
   for(const o of product.outputPorts){
    if(!record(o))return denied
    if(items.length>=contractCatalogLimit){hasMore=true;break}
    items.push({name:product.name,port:{demandId:work.demandId,productRef:product.productRef,releaseHash:product.releaseHash,portId:o.portId},contractRef:o.contractRef})
   }
  }
  return decodeContractCatalog({...scope,status:'available',items,hasMore},work)??denied
 }catch{return denied}
}
export async function readAnalysisFrame(gateway:Gateway,context:unknown,selector:WorkSelector,signal:AbortSignal,reader?:ExecutionReader):Promise<WorkListFrame>{
 try{
  signal.throwIfAborted()
  const matches=(row:AssignedWork)=>typeof selector==='string'?row.sessionId===selector:row.projectId===selector.projectId&&row.demandId===selector.demandId
  const roster=await gateway.listAssignedWork(context,selector)
  signal.throwIfAborted()
  if(roster.status!=='available'||roster.hasMore||roster.items.length!==1)return unavailable
  const work=roster.items[0]
  if(!work||!matches(work))return unavailable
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
  const execution=work.sessionId===null?undefined:await executionSnapshot(gateway,context,work,signal,reader)
  const postBaseline=['BASELINED','HANDED_OFF','FULFILLED','CLOSED'].includes(work.status)
  const deliverySnapshot=postBaseline?await readDemandDeliverySnapshot(gateway,context,work.demandId,signal,work,true):undefined
  const verificationHistory=postBaseline?await readDemandVerificationHistory(gateway,context,work.demandId,signal,true):undefined
  if(deliverySnapshot&&deliverySnapshot.aggregateRevision!==work.revision)return unavailable
  const contractCatalog=await readContractCatalog(gateway,context,work,signal)
  const analysis=decodeAnalysisSnapshot({contractCatalog,execution,demandStatus:work.status,deliverySnapshot,verificationHistory,demandId:work.demandId,projectId:work.projectId,sessionId:work.sessionId,revision:work.revision,intent:projectedIntent,issues,collaboration,hasMore,authorized:false},work)
  if(!analysis)return unavailable
  const after=await gateway.listAssignedWork(context,selector)
  signal.throwIfAborted()
  if(after.status!=='available')return unavailable
  const latest=after.items[0]
  if(after.hasMore||after.items.length!==1||!latest||!matches(latest)||latest.sessionId!==work.sessionId||latest.demandId!==work.demandId||latest.projectId!==work.projectId||latest.revision!==work.revision||latest.status!==work.status||latest.resumePending!==work.resumePending)return unavailable
  return {status:'available',items:[work],hasMore:false,analysis}
 }catch{return unavailable}
}

/** Resolve through the existing scoped reader, not tool-supplied authority. */
export async function readGovernanceReference(gateway:Gateway,context:unknown,value:unknown,sessionId:string,signal:AbortSignal){
 const reference=decodeGovernanceReference(value)
 if(!reference||reference.sessionId!==sessionId)return undefined
 const frame=await readAnalysisFrame(gateway,context,sessionId,signal)
 signal.throwIfAborted()
 if(frame.status!=='available'||frame.hasMore||frame.items.length!==1||!frame.analysis)return undefined
 return resolveGovernanceReference(frame.items[0]!,frame.analysis,reference)
}
