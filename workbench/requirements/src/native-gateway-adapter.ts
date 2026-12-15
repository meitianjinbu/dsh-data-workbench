import type { AnalysisPluginDependencies, TrustedPrincipal } from './analysis-tool.ts'

type Method = 'discoverDemandProducts'|'resolveDemandProductPort'|'loadDemandState'|'getInitialIntake'|'saveIntentDraft'|'saveAgreementDraft'|'saveDomainArtifact'|'getDomainArtifact'|'reportIssueDraft'|'advanceIssue'|'requestIssueCollaboration'|'verifyIssueEvidence'
type Gateway = Partial<Record<Method, (context:unknown,request:unknown,signal:AbortSignal)=>Promise<unknown>>>
/** Explicit capability allowlist. Host resolves an opaque context for each call;
 * the model cannot select a gateway method or supply the context. */
export function createNativeGatewayAdapter(gateway: Gateway, resolveContext: (actor: TrustedPrincipal, signal: AbortSignal)=>unknown | Promise<unknown>) {
  async function invoke(method: Method, actor: TrustedPrincipal, request: Record<string,unknown>, signal: AbortSignal) {
    signal.throwIfAborted()
    const context=await resolveContext(actor,signal)
    signal.throwIfAborted()
    if(context==null)throw Error('FORBIDDEN')
    const handler=gateway[method]
    if(typeof handler!=='function')throw Error('GATEWAY_METHOD_UNAVAILABLE')
    return handler.call(gateway,context,request,signal)
  }
  const command=(method:Method)=>(actor:TrustedPrincipal,request:Record<string,unknown>,signal:AbortSignal)=>invoke(method,actor,request,signal)
  const read=(method:Method)=>async(actor:TrustedPrincipal,demandId:string,signal:AbortSignal)=>{
    const result=await invoke(method,actor,{demandId},signal)
    signal.throwIfAborted()
    return result
  }
  return {
    ...(typeof gateway.discoverDemandProducts==='function'?{discoverDemandProducts:command('discoverDemandProducts')}:{}),
    ...(typeof gateway.resolveDemandProductPort==='function'?{resolveDemandProductPort:command('resolveDemandProductPort')}:{}),
    loadDemandState:read('loadDemandState'),
    loadInitialIntake:read('getInitialIntake'),
    saveIntentDraft:command('saveIntentDraft'),
    saveAgreementDraft:command('saveAgreementDraft'),
    saveDomainArtifact:command('saveDomainArtifact'),
    getDomainArtifact:command('getDomainArtifact'),
    reportIssue:command('reportIssueDraft'),
    advanceIssue:command('advanceIssue'),
    requestCollaboration:command('requestIssueCollaboration'),
    verifyIssue:command('verifyIssueEvidence'),
  } satisfies Partial<AnalysisPluginDependencies>
}
