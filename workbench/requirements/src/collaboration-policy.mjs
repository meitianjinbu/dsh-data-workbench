// Pure domain policy; persistence and trusted identity are host responsibilities.
const text=x=>typeof x==='string'&&x.trim().length>0
export function bindQuestion(demand,question,subject){
 if(!text(demand?.tenantId)||!text(demand?.projectId)||!text(demand?.demandId)||!text(question?.id)||!text(question?.question)||!Array.isArray(question.issueIds)||!question.issueIds.length||!question.issueIds.every(text)||!Number.isSafeInteger(subject?.revision)||subject.revision<1||!text(subject?.contentHash))throw Error('INVALID_QUESTION')
 const targetActorId=question.targetRole==='BUSINESS'?demand.requesterId:question.targetRole==='DATA_BP'?demand.bpId:null
 if(!text(targetActorId))throw Error('INVALID_TARGET')
 return {id:question.id,tenantId:demand.tenantId,projectId:demand.projectId,demandId:demand.demandId,targetActorId,targetRole:question.targetRole,question:question.question,issueIds:[...question.issueIds],subjectRevision:subject.revision,subjectHash:subject.contentHash,status:'OPEN'}
}
export function answerQuestion(request,principal,input){
 if(request.tenantId!==principal?.tenantId)throw Error('NOT_FOUND')
 if(request.targetActorId!==principal.actorId||!Array.isArray(principal.roles)||!principal.roles.includes(request.targetRole)||!Array.isArray(principal.projectIds)||!principal.projectIds.includes(request.projectId))throw Error('FORBIDDEN')
 if(input?.subjectRevision!==request.subjectRevision||input?.subjectHash!==request.subjectHash)throw Error('STALE_CONFIRMATION')
 if(request.status!=='OPEN')throw Error('REQUEST_NOT_OPEN')
 if(!text(input.answer))throw Error('INVALID_ANSWER')
 return {...structuredClone(request),status:'ANSWERED',response:{actorId:principal.actorId,answer:input.answer},authorized:false}
}
