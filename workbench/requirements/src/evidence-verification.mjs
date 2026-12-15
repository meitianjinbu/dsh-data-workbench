import {createHash} from 'node:crypto'
const text=x=>typeof x==='string'&&x.trim().length>0
// Trusted verifier adapter only; retrieved candidates never constitute evidence.
export async function verifyCandidate({candidate,principal,demandId,verifier,signal}) {
 if(!candidate||candidate.assurance!=='RETRIEVED_NOT_VERIFIED'||!text(candidate.sourceId)||!Number.isSafeInteger(candidate.revision)||candidate.revision<1||!text(candidate.locator))throw Error('INVALID_CANDIDATE')
 if(!text(principal?.tenantId)||!text(principal?.actorId)||!text(demandId)||typeof verifier!=='function')throw Error('INVALID_VERIFICATION_CONTEXT')
 signal?.throwIfAborted()
 const input=structuredClone(candidate)
 const result=await verifier({candidate:structuredClone(input),principal,demandId,signal})
 signal?.throwIfAborted()
 if(result?.access!=='ALLOW'||result.sourceId!==input.sourceId||result.revision!==input.revision||result.independent!==true||!text(result.method)||!text(result.locator)||!['PASS','FAIL'].includes(result.outcome))throw Error('UNVERIFIED_SOURCE')
 if(input.rule!==undefined&&(!text(input.rule)||result.rule!==input.rule))throw Error('UNVERIFIED_SOURCE')
 const ruleBinding=input.rule===undefined?[]:[input.rule]
 return {...(input.rule===undefined?{}:{rule:input.rule}),tenantId:principal.tenantId,demandId,sourceId:input.sourceId,revision:input.revision,method:result.method,locator:result.locator,outcome:result.outcome,assurance:'INDEPENDENT_CHECK',contentHash:createHash('sha256').update(JSON.stringify([input.sourceId,input.revision,result.method,result.locator,result.outcome,...ruleBinding])).digest('hex')}
}
