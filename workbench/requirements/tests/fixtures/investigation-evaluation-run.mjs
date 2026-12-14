import {extractInvestigationObservations} from './investigation-observations.mjs'
import {evaluateInvestigation} from './investigation-evaluator.mjs'
export function evaluateRecordedInvestigation({record,metadata,review}){
 const observed=extractInvestigationObservations(record)
 const result=evaluateInvestigation({
  ...metadata,
  inputTokens:observed.inputTokens,outputTokens:observed.outputTokens,elapsedMs:observed.elapsedMs,
  toolTrace:record.toolTrace,finalOutput:record.finalOutput,
  reviewedObservations:review?.observations,reviewEvidenceRef:review?.evidenceRef
 })
 return {sessionId:observed.sessionId,observed,result,releaseAuthorized:false}
}
