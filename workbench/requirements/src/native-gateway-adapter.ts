import type { AnalysisPluginDependencies, TrustedPrincipal } from './analysis-tool.ts'

type Gateway = Record<string, (...args: any[]) => Promise<unknown>>
/** Explicit capability allowlist. Host resolves an opaque context for each call;
 * the model cannot select a gateway method or supply the context. */
export function createNativeGatewayAdapter(gateway: Gateway, resolveContext: (actor: TrustedPrincipal, signal: AbortSignal)=>unknown | Promise<unknown>) {
  async function invoke(method: string, actor: TrustedPrincipal, request: Record<string,unknown>, signal: AbortSignal) {
    signal.throwIfAborted()
    const context=await resolveContext(actor,signal)
    signal.throwIfAborted()
    if(context==null)throw Error('FORBIDDEN')
    return gateway[method](context,request,signal)
  }
  const command=(method:string)=>(actor:TrustedPrincipal,request:Record<string,unknown>,signal:AbortSignal)=>invoke(method,actor,request,signal)
  const read=(method:string)=>async(actor:TrustedPrincipal,demandId:string,signal:AbortSignal)=>{
    const result=await invoke(method,actor,{demandId},signal)
    signal.throwIfAborted()
    return result
  }
  return {
    ...(typeof gateway.saveNativeProposal==='function'?{saveNativeProposal:command('saveNativeProposal')}:{}),
    ...(typeof gateway.getNativeProposal==='function'?{getNativeProposal:command('getNativeProposal')}:{}),
    ...(typeof gateway.readDemandOriginal==='function'?{readDemandOriginal:command('readDemandOriginal')}:{}),
    ...(typeof gateway.readDemandSourceFragment==='function'?{readDemandSourceFragment:command('readDemandSourceFragment')}:{}),
    ...(typeof gateway.discoverDemandProductCandidates==='function'?{discoverDemandProductCandidates:command('discoverDemandProductCandidates')}:{}),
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
