import type {BusinessQuestion,BusinessQuestionFrame,BusinessAnswerRequest,BusinessAnswerResult} from './types.ts'
const record=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const text=(value:unknown,limit=512):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=limit
const revision=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0
/** Protocol limit for question and answer text; no silent truncation. */
export const BUSINESS_ANSWER_LIMIT=8000

/** Reconstruct only recipient fields; reject unbounded or ambiguous snapshots. */
export function decodeBusinessQuestions(value:unknown):Extract<BusinessQuestionFrame,{status:'available'}>|undefined{
 if(!record(value)||value.status!=='available'||typeof value.hasMore!=='boolean'||!Array.isArray(value.items)||value.items.length>50||(value.hasMore&&value.items.length!==50))return undefined
 const items:BusinessQuestion[]=[],ids=new Set<string>()
 for(const row of value.items){
  if(!record(row)||!text(row.requestId)||!text(row.demandId)||!text(row.projectId)||!text(row.title)||!text(row.question,BUSINESS_ANSWER_LIMIT)||!revision(row.subjectRevision)||!text(row.subjectHash)||ids.has(row.requestId))return undefined
  ids.add(row.requestId)
  items.push({requestId:row.requestId,demandId:row.demandId,projectId:row.projectId,title:row.title,question:row.question,subjectRevision:row.subjectRevision,subjectHash:row.subjectHash})
 }
 return {status:'available',items,hasMore:value.hasMore}
}
export function sameBusinessQuestion(a:BusinessQuestion,b:BusinessQuestion):boolean{
 return a.requestId===b.requestId&&a.projectId===b.projectId&&a.demandId===b.demandId&&a.subjectRevision===b.subjectRevision&&a.subjectHash===b.subjectHash&&a.question===b.question&&a.title===b.title
}
/** Reject extra command fields rather than accepting wire-supplied identity or policy. */
export function decodeBusinessAnswerRequest(value:unknown):BusinessAnswerRequest|undefined{
 if(!record(value)||Object.keys(value).length!==6||!text(value.requestId)||!revision(value.subjectRevision)||!text(value.subjectHash)||!text(value.answer,BUSINESS_ANSWER_LIMIT)||!text(value.commandId)||!text(value.idempotencyKey))return undefined
 return {requestId:value.requestId,subjectRevision:value.subjectRevision,subjectHash:value.subjectHash,answer:value.answer,commandId:value.commandId,idempotencyKey:value.idempotencyKey}
}
/** Only an exact non-authoritative receipt confirms that an answer committed. */
export function decodeBusinessAnswer(value:unknown,request:BusinessAnswerRequest):Extract<BusinessAnswerResult,{status:'ANSWERED'}>|undefined{
 if(!record(value)||value.status!=='ANSWERED'||value.requestId!==request.requestId||value.authorized!==false)return undefined
 return {status:'ANSWERED',requestId:request.requestId,authorized:false}
}
