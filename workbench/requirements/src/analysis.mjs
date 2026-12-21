/**
 * Requirement analysis vertical slice on DSH: deterministic evidence provenance,
 * risk candidates and role-bound clarifications. This is not an AI model or an
 * enterprise catalog connector. Never claim a professional finding is verified
 * solely because a keyword or retrieved candidate matched.
 */
import { createHash, randomUUID } from 'node:crypto'
const kinds=['HISTORY','ASSET','SEMANTIC','LINEAGE','EXPERIENCE']
const text=x=>typeof x==='string'&&x.trim().length>0
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const clone=x=>structuredClone(x)
export class AnalysisError extends Error {
 constructor(code) { super(code);this.code=code;this.name='AnalysisError' }
}
const fail=code=>{throw new AnalysisError(code)}
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
export function authenticatedPrincipal(principal,tenantId) {
 if(!obj(principal)||!text(principal.tenantId)||!text(principal.actorId)||!Array.isArray(principal.roles)||!principal.roles.length||!principal.roles.every(text))fail('UNAUTHENTICATED')
 if(tenantId!==undefined&&principal.tenantId!==tenantId)fail('TENANT_MISMATCH')
 if (principal.projectIds !== undefined && (!Array.isArray(principal.projectIds) || !principal.projectIds.every(id=>typeof id==='string'&&id.trim().length>0))) throw new AnalysisError('FORBIDDEN')
 if(principal.domainIds!==undefined&&(!Array.isArray(principal.domainIds)||!principal.domainIds.every(text)))fail('FORBIDDEN')
 return Object.freeze({tenantId:principal.tenantId,actorId:principal.actorId,roles:Object.freeze([...principal.roles]),...(principal.projectIds===undefined?{}:{projectIds:Object.freeze([...principal.projectIds])}),...(principal.domainIds===undefined?{}:{domainIds:Object.freeze([...principal.domainIds])})})
}
const auth=authenticatedPrincipal
function validatedIntake(intake) {
 if(!obj(intake)||!text(intake.message)||!Array.isArray(intake.sourceRefs)||!Array.isArray(intake.attachments))fail('INVALID_INPUT')
 const check=x=>obj(x)&&text(x.id)&&text(x.version)&&text(x.locator)
 if(!intake.sourceRefs.every(check)||!intake.attachments.every(x=>check(x)&&text(x.kind)))fail('INVALID_INPUT')
 return clone(intake)
}
function riskSignals(message, evidence, tenantId, demandId) {
 const combined=(message+' '+evidence.map(x=>x.summary).join(' ')).toLowerCase()
 const issue=(type,role,description,reason,sourceIds=[])=>({
  id:randomUUID(),tenantId,demandId,revision:1,type,ownerRole:role,
  description,resolutionCondition:reason,affectedRefs:[],evidenceRefs:sourceIds,
  blockingActions:['BASELINE'],status:'OPEN',resolutionRefs:[]
 })
 const issues=[]
 // Heuristics are explicitly review prompts, not verified engineering facts.
 if(/续约|retention|renewal/.test(combined)&&/财务|销售|finance|sales/.test(combined))
   issues.push(issue('SEMANTIC','BUSINESS','续约率应按销售经营主体还是财务结算主体定义？','业务确认应用场景与正确口径'))
 if(/合同|grain|去重|重签|重复|contract/.test(combined))
   issues.push(issue('TECHNICAL','DATA_BP','请核验合同版本、去重键、统计粒度与指标分母；不得直接把检索结论当事实','BP 使用独立数据样本或工具进行专业验证',evidence.filter(x=>x.kind==='EXPERIENCE'||x.kind==='LINEAGE').map(x=>x.sourceId)))
 if(!evidence.some(x=>x.kind==='ASSET'))issues.push(issue('DATA','DATA_BP','未找到可验证的在用数据资产，需执行资产检索/数据探查','提供可访问的有效资产与绑定证据'))
 if(!evidence.some(x=>x.kind==='LINEAGE'))issues.push(issue('TECHNICAL','DATA_BP','缺少可验证的血缘链路，需检查上游变更与影响范围','补充版本化血缘证据'))
 return issues
}
/**
 * Source search is injected. Only a trusted, tenant- and ACL-enforcing adapter
 * may provide ALLOW; retrieval scores never override DENY or stale status.
 */
export function createAnalysisSession({connector,maxCandidates=30}={}) {
 if(!obj(connector)||typeof connector.search!=='function')fail('CONNECTOR_REQUIRED')
 if(!Number.isSafeInteger(maxCandidates)||maxCandidates<1||maxCandidates>200)fail('INVALID_BUDGET')
 const byId=new Map()
 const requestIndex=new Map()
 const eventLog=new Map()
 return {
  async analyze({principal,demandId,intake,tenantId,signal}={}) {
   const checkAbort=()=>{if(signal?.aborted)fail('ABORTED')}
   checkAbort()
   const actor=auth(principal,tenantId)
   if(!actor.roles.includes('BUSINESS')&&!actor.roles.includes('DATA_BP'))fail('FORBIDDEN')
   if(!text(demandId))fail('INVALID_INPUT')
   const input=validatedIntake(intake)
   const evidence=[],rejections=[],retrievalFailures=[]
   const seen=new Set()
   for(const kind of kinds) {
    checkAbort()
    let rows
    try {
     rows=await connector.search({kind,tenantId:actor.tenantId,principal:actor,demandId,query:input.message,sourceRefs:clone(input.sourceRefs),limit:maxCandidates,signal})
     checkAbort()
     if(!Array.isArray(rows))throw Error('INVALID_CONNECTOR_RESULT')
    }catch(_error) {checkAbort();retrievalFailures.push({kind,reason:'RETRIEVAL_UNAVAILABLE'});continue}
    for(const candidate of rows.slice(0,maxCandidates)) {
     if(!obj(candidate)||candidate.kind!==kind||!text(candidate.id))continue
     const key=kind+':'+candidate.id
     if(seen.has(key))continue
     seen.add(key)
     if(candidate.access!=='ALLOW'){rejections.push({kind,reason:'NOT_AUTHORIZED'});continue}
     if(!['ACTIVE','VERIFIED'].includes(candidate.status)){rejections.push({sourceId:candidate.id,kind,reason:'STALE_SOURCE'});continue}
     if(!text(candidate.locator)||!Number.isSafeInteger(candidate.revision)||candidate.revision<1||!text(candidate.summary)){
      rejections.push({sourceId:candidate.id,kind,reason:'INCOMPLETE_PROVENANCE'});continue
     }
     evidence.push({sourceId:candidate.id,kind,revision:candidate.revision,locator:candidate.locator,summary:candidate.summary,
      assurance:'RETRIEVED_NOT_VERIFIED',score:typeof candidate.score==='number'?candidate.score:null})
    }
   }
   const issues=riskSignals(input.message,evidence,actor.tenantId,demandId)
   const revision=1
   const subjectHash=sha({tenantId:actor.tenantId,demandId,intake:input,evidence,issues:issues.map(x=>({type:x.type,ownerRole:x.ownerRole,description:x.description}))})
   const requests=[]
   for(const role of ['BUSINESS','DATA_BP']) {
    const matching=issues.filter(x=>x.ownerRole===role)
    if(!matching.length)continue
    const request={id:randomUUID(),tenantId:actor.tenantId,demandId,revision,issueIds:matching.map(x=>x.id),targetRole:role,
     question:role==='BUSINESS'?'请只确认业务口径与使用场景，不需要提供数据表或 SQL。':'请核查资产、血缘、历史需求和工程风险证据，提交专业审查意见。',
     subjectRefs:[{kind:'Analysis',id:demandId,revision,contentHash:subjectHash}],status:'OPEN'}
    requests.push(request)
   }
   const result={id:randomUUID(),tenantId:actor.tenantId,demandId,revision,subjectHash,intake:input,
    evidence,rejections,retrievalFailures,issues,requests,stage:'AWAITING_BP_REVIEW',
    readiness:(evidence.some(x=>x.kind==='ASSET')&&evidence.some(x=>x.kind==='LINEAGE')&&!retrievalFailures.length)?'NEEDS_HUMAN_REVIEW':'BLOCKED_MISSING_CONTEXT',
    authorized:false}
   checkAbort()
   byId.set(result.id,clone(result))
   eventLog.set(result.id,requests.map(request=>({
     eventId:randomUUID(),tenantId:result.tenantId,demandId:result.demandId,
     type:'collaboration.requested',requestId:request.id,subjectHash:result.subjectHash
   })))
   for(const request of requests)requestIndex.set(request.id,result.id)
   return clone(result)
  },
  async respond({principal,requestId,subjectRevision,subjectHash,answer}={}) {
   const actor=auth(principal)
   const id=requestIndex.get(requestId)
   const result=byId.get(id)
   if(!result||actor.tenantId!==result.tenantId)fail('NOT_FOUND')
   const request=result.requests.find(x=>x.id===requestId)
   if(!request)fail('NOT_FOUND')
   if(subjectRevision!==result.revision||subjectHash!==result.subjectHash)fail('STALE_CONFIRMATION')
   if(!text(answer))fail('INVALID_INPUT')
   if(!actor.roles.includes(request.targetRole))fail('FORBIDDEN')
   if(request.status!=='OPEN')fail('REQUEST_NOT_OPEN')
   request.status='ANSWERED'
   request.response={actorId:actor.actorId,answer}
   eventLog.get(id).push({eventId:randomUUID(),tenantId:result.tenantId,demandId:result.demandId,
     type:'collaboration.responded',requestId:request.id,subjectHash:result.subjectHash,actorId:actor.actorId})
   if(result.requests.length>0&&result.requests.every(x=>x.status==='ANSWERED'))result.stage='READY_FOR_AUTHORIZED_DECISION'
   return clone(request)
  },
  snapshot(id) {const result=byId.get(id);if(!result)fail('NOT_FOUND');return clone(result)},
  events(id) {if(!byId.has(id))fail('NOT_FOUND');return clone(eventLog.get(id)||[])}
 }
}
