// Host-side observation extraction; not an independent semantic oracle.
export function extractInvestigationObservations({sessionId,binding,usage,elapsedMs,state}){
 if(typeof sessionId!=='string'||!sessionId||binding?.sessionId!==sessionId)throw Error('SESSION_BINDING_MISMATCH')
 if(!Array.isArray(state?.issues)||!Array.isArray(state?.collaboration))throw Error('MISSING_BUSINESS_STATE')
 const measure=v=>Number.isFinite(v)&&v>=0?v:null
 const requests=state.collaboration.filter(c=>c.targetRole==='BUSINESS')
 // Unknown role metadata must not silently become zero business questions.
 const businessQuestionCount=state.collaboration.every(c=>typeof c.targetRole==='string')?requests.length:null
 return {sessionId,inputTokens:measure(usage?.inputTokens),outputTokens:measure(usage?.outputTokens),elapsedMs:measure(elapsedMs),businessQuestionCount,collaborationRecordCount:state.collaboration.length,unresolvedIssues:state.issues.filter(i=>['INVESTIGATING','WAITING_DECISION','OPEN'].includes(i.status)).map(i=>({id:i.id,status:i.status})),negativeEvidence:state.issues.flatMap(i=>(i.evidence??[]).filter(e=>e.outcome==='FAIL').map(e=>({issueId:i.id,evidenceId:e.evidenceId,sourceId:e.sourceId}))),classification:'HOST_OBSERVATIONS_NOT_INDEPENDENT_REVIEW'}
}
