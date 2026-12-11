/**
 * Host-owned, parameterized application adapter for V1.1 demand/review commands.
 *
 * IMPORTANT: this adapter is NOT a model-facing DSH tool. The host must verify
 * user identity via a real gateway and implement runTransaction with BEGIN,
 * COMMIT/ROLLBACK and a restricted Postgres connection. No arbitrary SQL
 * execution is exposed. Identity claims in request payloads are ignored.
 */
const validText = x => typeof x === 'string' && x.trim().length > 0
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const natural = x => Number.isSafeInteger(x) && x > 0
export class ReviewGatewayError extends Error {
 constructor(code) { super(code); this.code=code; this.name='ReviewGatewayError' }
}
const fail = code => {throw new ReviewGatewayError(code)}
function validCommand(request, fields) {
 if(!object(request) || !fields.every(field=>validText(request[field])))fail('INVALID_INPUT')
}
function roleFor(principal,role) {
 if(!principal.roles.includes(role))fail('FORBIDDEN')
 return role
}
function verifyPrincipal(principal) {
 if(!object(principal)||!validText(principal.tenantId)||!validText(principal.actorId)
   ||!Array.isArray(principal.roles)||!principal.roles.length
   ||!principal.roles.every(validText))fail('UNAUTHENTICATED')
 return principal
}
function exactAnswerRole(principal) {
 const allowed=principal.roles.filter(role=>role==='BUSINESS'||role==='DATA_BP')
 if(allowed.length!==1)fail(allowed.length===0?'FORBIDDEN':'AMBIGUOUS_ROLE')
 return allowed[0]
}
/**
 * Required transaction dependency:
 * - open a dedicated restricted Postgres connection, BEGIN before callback;
 * - run callback on that same client; COMMIT on success / ROLLBACK on failure;
 * - release/clean the connection, never reuse prior tenant GUC state;
 * - do not allow raw user/model SQL through query().
 * This adapter is not deployable without that real, tested infrastructure.
 */
export function createReviewGateway({authenticate,runTransaction}={}) {
 if(typeof authenticate!=='function'||typeof runTransaction!=='function')fail('ADAPTER_REQUIRED')
 async function invoke(hostContext, requiredRole, statement, parameters) {
  // Identity is always taken from a trusted host callback. Never from params.
  const principal=verifyPrincipal(await authenticate(hostContext))
  const role=requiredRole==='ANSWER'?exactAnswerRole(principal):roleFor(principal,requiredRole)
  return runTransaction(async db=>{
   if(!db || typeof db.query!=='function')fail('INVALID_DB_CLIENT')
   await db.query("SELECT set_config('workbench.tenant_id',$1,true) AS value",[principal.tenantId])
   await db.query("SELECT set_config('workbench.actor_id',$1,true) AS value",[principal.actorId])
   await db.query("SELECT set_config('workbench.actor_role',$1,true) AS value",[role])
   await db.query("SELECT set_config('workbench.project_ids',$1,true) AS value",[JSON.stringify(Array.isArray(principal.projectIds)&&principal.projectIds.every(validText)?principal.projectIds:[])])
   const result=await db.query(statement,parameters)
   if(!Array.isArray(result?.rows)||!result.rows.length||!object(result.rows[0].payload))fail('INVALID_DB_RESPONSE')
   return structuredClone(result.rows[0].payload)
  })
 }
 return {
  async submitDemand(hostContext,request) {
   validCommand(request,['demandId','title','commandId','idempotencyKey'])
   if(!object(request.intake)||!validText(request.intake.message)
     ||!Array.isArray(request.intake.attachments)||!Array.isArray(request.intake.sourceRefs))fail('INVALID_INTAKE')
   return invoke(hostContext,'BUSINESS',
    'SELECT workbench.submit_demand($1,$2,$3,$4,$5,$6::jsonb) AS payload',
    [request.demandId,request.title,request.projectId??null,request.commandId,request.idempotencyKey,request.intake])
  },
  async advanceDemand(hostContext,request) {
   validCommand(request,['demandId','next','commandId','idempotencyKey'])
   if(!natural(request.expectedRevision))fail('INVALID_INPUT')
   return invoke(hostContext,'DATA_BP',
    'SELECT workbench.advance_demand($1,$2,$3,$4,$5) AS payload',
    [request.demandId,request.next,request.expectedRevision,request.commandId,request.idempotencyKey])
  },
  async openAnalysisReview(hostContext,request) {
   validCommand(request,['demandId','analysisId','commandId','idempotencyKey'])
   if(!natural(request.expectedRevision)||!object(request.analysis)
     ||!Array.isArray(request.questions)||request.questions.length===0)fail('INVALID_INPUT')
   return invoke(hostContext,'DATA_BP',
    'SELECT workbench.open_analysis_review($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7) AS payload',
    [request.demandId,request.analysisId,request.expectedRevision,request.analysis,
     request.questions,request.commandId,request.idempotencyKey])
  },
  async answerCollaboration(hostContext,request) {
   validCommand(request,['requestId','subjectHash','answer','commandId','idempotencyKey'])
   if(!natural(request.subjectRevision))fail('INVALID_INPUT')
   return invoke(hostContext,'ANSWER',
    'SELECT workbench.answer_collaboration($1,$2,$3,$4,$5,$6) AS payload',
    [request.requestId,request.subjectRevision,request.subjectHash,request.answer,
     request.commandId,request.idempotencyKey])
  },
 }
}
