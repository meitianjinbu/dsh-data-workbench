import { useEffect, useMemo, useState } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-gateway/client'
import dataosRemote from '@deepseek-ai/dsh-dataos/remote'
import type {} from '@deepseek-ai/dsh-client-resources/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-browser/client'
import { DeclaredRelations } from './DeclaredRelations.tsx'
import { ProductPortToolView } from './ProductPortToolView.tsx'
import { DemandAnalysisPanel } from './DemandAnalysisPanel.tsx'
import { MyWork } from './MyWork.tsx'
import { ProductNavigation,ProductLeading,homePanel,projectsPanel,focusPanel } from './ProductNavigation.tsx'
import type {SubmitBusinessAnswer} from './BusinessQuestionPanel.tsx'
import { DecisionWorkContext,WorkHeader,WorkScopeLine,useSessionWork,type FollowSessionWork } from './WorkScope.tsx'
import {workTarget,exactFocusWork,type WorkTarget} from './workbench-projection.ts'
import type {AssignedWork} from '../types.ts'
import type {WorkFollower} from './authorized-work-stream.ts'
import { matchesWorkDemand } from './assigned-work.ts'
import { createAuthorizedWorkFollower,createBusinessQuestionFollower } from './authorized-work-stream.ts'
import type { PortResultReference } from './port-result-reference.ts'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { initialToolOpen,investigationQuote,makeToolFocus,verifiedSuggestion,type FocusNavigationParams } from './work-navigation.ts'
import type { CandidateRequest, CandidateResult, PortRequest, CandidateRevisionResult, SaveCandidateRequest, SaveCandidateResult, CandidateRecoveryRequest, CandidateRecoveryResult, CandidateListRequest, CandidateListResult } from '../types.ts'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { parsePortAddress } from './address.ts'
import { portProvider } from './provider.ts'
import { decodePortView, type PortView } from './contract-view.ts'
import { resolveFieldNavigation, type FieldNavigationParams } from './edit-history.ts'
import { ContractWorkspace } from './ContractWorkspace.tsx'

declare module '@deepseek-ai/dsh-client-ui-sidebar-right/client' {
  interface SidebarRightResourceParamsMap {
    'dataos-port': FieldNavigationParams | FocusNavigationParams
  }
}

const id = '@deepseek-ai/dsh-dataos/published-port'
const analysisId='@deepseek-ai/dsh-dataos/demand-analysis'
const analysisKind='dataos-demand-analysis'
const relationId = '@deepseek-ai/dsh-dataos/published-relations'
const contractKind = 'dataos-published-port'
const relationsKind = 'dataos-published-relations'
export const inject = ['resources', 'remote', 'slots', 'sidebarRightTabs', 'sidebarRight']

type ListCandidates = (request:CandidateListRequest,signal:AbortSignal)=>Promise<CandidateListResult>
type Recover = (request: CandidateRecoveryRequest, signal: AbortSignal) => Promise<CandidateRecoveryResult>
type Revision = (port: PortRequest, signal: AbortSignal) => Promise<CandidateRevisionResult>
type Save = (request: SaveCandidateRequest, signal: AbortSignal) => Promise<SaveCandidateResult>
type Validate = (request: CandidateRequest, signal: AbortSignal) => Promise<CandidateResult>
function PortBody({ useTabInfo, useResource, sessionId, inputActions, validate, revision, save, recover, listCandidates, followSessionWork, sidebar, relationsOnly }: PropsRuntime<'sidebar.right.pane.tab'> & { validate: Validate; revision: Revision; save: Save; recover: Recover; listCandidates:ListCandidates; followSessionWork:FollowSessionWork; sidebar: Context['sidebarRight']; relationsOnly: boolean }) {
  const { tab, panel, sidebar:presentation } = useTabInfo()
  const work=useSessionWork(tab.visible?sessionId:undefined,followSessionWork)
  const state = useResource<'dataos-port'>(tab.contentId)
  const frame = state.status === 'live' && state.value?.status === 'available' ? state.value : undefined
  const address = tab.contentId
  const port = useMemo(()=>parsePortAddress(address),[address])
  const [verified, setVerified] = useState<{ address: string; frame: Extract<import('../types.ts').PortFrame, {status: 'available'}>; view: PortView | undefined }>()
  useEffect(() => {
    let active = true
    const request = parsePortAddress(address)
    setVerified(undefined)
    if (frame && request) {
      const json = frame.viewJson
      void decodePortView(json, request).then(view => {
        if (active) setVerified({ address, frame, view })
      })
    }
    return () => { active = false }
  }, [address, frame])
  if (!frame) return <p role="status">{state.status === 'loading' ? '正在读取授权资源…' : '资源不可用'}</p>
  if (!verified || verified.address !== address || verified.frame !== frame) return <p role="status">正在验证契约版本…</p>
  if (!verified.view) return <p role="alert">资源完整性验证失败</p>
  if (!port) return <p role="alert">资源地址不可用</p>
  const view = verified.view
  const demandId = port.demandId
  function liveAction(run:()=>void):boolean {
    if (!tab.visible || tab.signal.aborted) return false
    try { run(); return true } catch { return false }
  }
  if (relationsOnly) return <section style={{padding:12,height:'100%',minHeight:0,boxSizing:'border-box',display:'flex',flexDirection:'column',gap:8,overflow:'auto'}}>
    <details style={{flex:'0 0 auto',overflowWrap:'anywhere'}}><summary>{matchesWorkDemand(work,sessionId,demandId)&&work?'项目 '+work.projectId+' · r'+work.revision:'工作归属待确认'} · 工作情境</summary><WorkScopeLine work={work} sessionId={sessionId} demandId={port.demandId}/></details>
    <DeclaredRelations key={JSON.stringify([sessionId,address,view.contractRef.contentHash])} workspace port={port} view={view} canLocate={()=>tab.visible && !tab.signal.aborted} onLocate={pointer=>{liveAction(()=>sidebar.openResourceIn(sessionId,address,{kind:contractKind,paneId:panel.id,preferNewPane:true,params:{dataosField:pointer,baseHash:view.contractRef.contentHash}}))}}/>
  </section>
  const navigationField = resolveFieldNavigation(tab.navigation.params, view.contractRef.contentHash, view.contract)
  const focusContext={sessionId,address,baseHash:view.contractRef.contentHash}
  const focusSuggestion=verifiedSuggestion(tab.navigation.params,focusContext,view.contract)
  const initialSuggestion=initialToolOpen(tab.navigation.params,focusContext,view.contract,tab.navigation.revision,tab.visible)
  function quoteForAI(pointer?:string):boolean {
    if(!tab.visible||tab.signal.aborted||!matchesWorkDemand(work,sessionId,demandId))return false
    const quote=investigationQuote(address,view,pointer)
    if(!quote)return false
    try{return inputActions.insertQuote(quote)}catch{return false}
  }
  return <ContractWorkspace tabVisible={tab.visible} {...(initialSuggestion===undefined?{}:{initialSuggestion})} {...(focusSuggestion===undefined?{}:{focusSuggestion})} {...(matchesWorkDemand(work,sessionId,port.demandId)?{quoteForAI}:{})} workScope={<WorkScopeLine work={work} sessionId={sessionId} demandId={port.demandId}/>} listCandidates={signal=>listCandidates({port,baseHash:view.contractRef.contentHash},signal)} workspaceTools={{openRelations:placement=>liveAction(()=>{if(placement==='float'){sidebar.openResourceIn(sessionId,address,{kind:relationsKind,destination:'float'});return}sidebar.openResourceIn(sessionId,address,{kind:relationsKind,paneId:panel.id,preferNewPane:true})}),openBrowser:url=>liveAction(()=>tab.actions.openTab('browser',{preferNewPane:true,params:{url}})),...(!panel.isFloating?{presentation:{fullscreen:presentation.fullscreen,toggle:()=>liveAction(()=>{if(presentation.fullscreen)sidebar.exitFullscreen();else sidebar.enterFullscreen()})}}:{})}} {...(navigationField === undefined ? {} : { navigationField })} navigationRevision={tab.navigation.revision} key={JSON.stringify([sessionId,address,verified.view.contractRef.contentHash])} view={view} port={port} revision={signal => revision(port, signal)} save={save} recover={(id, signal) => recover({ port, id, baseHash: view.contractRef.contentHash }, signal)} validate={(documentJson, signal) => validate({ port, baseHash: view.contractRef.contentHash, documentJson }, signal)} />
}
/** Mount this optional package's generated Remote before registering any feature.
 * The native gateway owns transport, contribution lifetime and cancellation.
 * @param ctx - Client plugin context.
 * @returns after contribution installation and feature registration.
 */
export async function apply(ctx: Context): Promise<void> {
  await ctx.remote.$mount(dataosRemote)
  ctx.inject(['remote.dataos'], registerWorkspace)
}

function registerWorkspace(ctx: Context): void {
  const followAssignedWork=createAuthorizedWorkFollower(options=>ctx.remote.$stream(options),signal=>ctx.remote.dataos.followAssignedWork({scope:'assigned'},signal))
  const followBusinessQuestions=createBusinessQuestionFollower(options=>ctx.remote.$stream(options),signal=>ctx.remote.dataos.followBusinessQuestions({scope:'business'},signal))
  const submitBusinessAnswer:SubmitBusinessAnswer=async(request,signal)=>{
    const result=await ctx.remote.dataos.answerBusinessQuestion(request,signal)
    return result.ok?result.value:{status:'unavailable',authorized:false}
  }
  const followSessionWork:FollowSessionWork=(sessionId,signal,onCarrierLost)=>createAuthorizedWorkFollower(options=>ctx.remote.$stream(options),generation=>ctx.remote.dataos.followAssignedWork({scope:'session',sessionId},generation))(signal,onCarrierLost)
  const followAnalysis:FollowSessionWork=(sessionId,signal,onCarrierLost)=>createAuthorizedWorkFollower(options=>ctx.remote.$stream(options),generation=>ctx.remote.dataos.followAssignedWork({scope:'analysis',sessionId},generation))(signal,onCarrierLost)
  ctx.effect(() => ctx.resources.register(portProvider(ctx.remote.dataos)), 'dataos: native port provider')
  ctx.effect(()=>ctx.sidebarRightTabs.register({id:analysisId,kind:analysisKind,title:()=> '需求调查'}),'dataos: native demand analysis tab')
  function AnalysisBody({useTabInfo,sessionId,inputActions}:PropsRuntime<'sidebar.right.pane.tab'>){
   const {tab}=useTabInfo()
   const work=useSessionWork(tab.visible?sessionId:undefined,followSessionWork)
   if(!tab.visible||tab.signal.aborted)return null
   if(!work)return <p role="status">当前会话工作归属不可用。</p>
   return <div style={{height:'100%',overflow:'auto',padding:8,boxSizing:'border-box'}}><DemandAnalysisPanel key={JSON.stringify([work.projectId,work.demandId,sessionId])} work={work} follow={followAnalysis} onClose={()=>tab.actions.close()} insertQuote={text=>{if(tab.signal.aborted||!tab.visible)return false;try{return inputActions.insertQuote(text)}catch{return false}}}/></div>
  }
  ctx.effect(()=>ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register({name:'sidebar.right.pane.tab',key:analysisId},AnalysisBody)),'dataos: native demand analysis body')
  ctx.inject(['layout','uiWorkspace','uiSession.sessionStatus','slots'],(scope:Context)=>{
    scope.slots.inject('conversation.decision.context',()=>scope.slots.register({name:'conversation.decision.context',id:'dataos-decision-scope',order:10,inject:()=>({followSessionWork})},DecisionWorkContext))
    // Only the navigation intent is retained within this plugin scope. The focus panel
    // reads a new exact-session lease; it never restores a cached domain record.
    type FocusRoute={target:WorkTarget;origin:'home'|'projects';follow:WorkFollower}
    let focusRoute:FocusRoute|undefined
    let returnProject:string|undefined
    function showFocus(work:AssignedWork,origin?:FocusRoute['origin']){
      const target=workTarget(work)
      if(!target)return
      const previous=focusRoute
      const same=previous!==undefined&&previous.target.projectId===target.projectId&&previous.target.demandId===target.demandId&&previous.target.sessionId===target.sessionId
      const follow:WorkFollower=async function*(signal,lost){
        for await(const frame of followSessionWork(target.sessionId,signal,lost)){
          if(!exactFocusWork(frame,target)){yield {status:'unavailable'};return}
          yield frame
        }
      }
      focusRoute={target,origin:origin??(same&&previous?previous.origin:'home'),follow}
      scope.layout.selectPanel(focusPanel)
    }
    function closeFocus(){
      const route=focusRoute
      returnProject=route?.origin==='projects'?route.target.projectId:undefined
      scope.layout.selectPanel(route?.origin==='projects'?projectsPanel:homePanel)
    }
    scope.slots.inject('conversation.session.header.actions',()=>scope.slots.register({name:'conversation.session.header.actions',id:'dataos-work-scope',order:10,inject:()=>({followSessionWork,returnToWork:(work:AssignedWork)=>showFocus(work),openAnalysis:(sessionId:PropsRuntime<'conversation.session.header.actions'>['sessionId'])=>{scope.sidebarRight.openTabIn(sessionId,analysisKind)}})},WorkHeader))
    const workProps=()=>({openSession:(target:Parameters<Context['uiWorkspace']['openSession']>[0])=>scope.uiWorkspace.openSession(target),followAssignedWork,followAnalysis,followBusinessQuestions,submitBusinessAnswer})
    scope.slots.inject('main',()=>{
      const dispose=scope.slots.register({name:'main',key:homePanel,inject:()=>({...workProps(),view:'home' as const,openInvestigation:(work:AssignedWork)=>showFocus(work,'home')})},MyWork)
      // DataOS owns the initial product entry; native Session navigation remains explicit.
      scope.layout.selectPanel(homePanel)
      return dispose
    })
    scope.slots.inject('main',()=>scope.slots.register({name:'main',key:projectsPanel,inject:()=>({...workProps(),view:'projects' as const,initialProject:returnProject??'',openInvestigation:(work:AssignedWork)=>showFocus(work,'projects')})},MyWork))
    scope.slots.inject('main',()=>scope.slots.register({name:'main',key:focusPanel,inject:()=>({...workProps(),view:'focus' as const,followAssignedWork:focusRoute?.follow??followAssignedWork,...(focusRoute?{focusTarget:focusRoute.target}:{}),closeFocus})},MyWork))
    scope.slots.inject('sidebar',()=>scope.slots.register({name:'sidebar',priority:-100,inject:()=>({selectPanel:(panel:typeof homePanel)=>{returnProject=undefined;scope.layout.selectPanel(panel)},toggleSidebar:()=>scope.layout.toggleSidebar(),followAssignedWork,followBusinessQuestions})},ProductNavigation))
    scope.slots.inject('shell.leading',()=>scope.slots.register({name:'shell.leading',priority:-100,inject:()=>({toggleSidebar:()=>scope.layout.toggleSidebar()})},ProductLeading))
  })
  ctx.slots.inject('tool.call.toolview',()=>ctx.slots.register({
    name:'tool.call.toolview',key:'product_port_resolve',
    inject:sessionId=>({openPort:(reference:PortResultReference,view:'contract'|'relations'|'quality')=>{
      const params=view==='relations'?undefined:makeToolFocus(sessionId,reference.address,reference.baseHash,view==='quality'?'quality':'structure',crypto.randomUUID())
      if(view!=='relations'&&!params)return
      ctx.sidebarRight.openResourceIn(sessionId,reference.address,{kind:view==='relations'?relationsKind:contractKind,...(params===undefined?{}:{params})})
    }}),
  },ProductPortToolView))
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id, kind: contractKind, keepMounted: true, patterns: ['dsh-resource://dataos-port/**'],
    canOpen: address => parsePortAddress(address) !== undefined,
    title: address => {
      const request = parsePortAddress(address)
      return request ? request.productRef.id + ' / ' + request.portId : 'DataOS'
    },
  }), 'dataos: native port tab')
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id:relationId,kind:relationsKind,keepMounted:true,priority:'fallback',patterns:['dsh-resource://dataos-port/**'],
    canOpen:address=>parsePortAddress(address)!==undefined,
    title:address=>{const request=parsePortAddress(address);return request?'关系 / '+request.productRef.id+' / '+request.portId:'DataOS 关系'}
  }), 'dataos: native published relations tab')
  const validate: Validate = async (request, signal) => {
    const result = await ctx.remote.dataos.validateCandidate(request, signal)
    return result.ok ? result.value : { status: 'unavailable', authorized: false }
  }
  const revision: Revision = async (request, signal) => {
    const result = await ctx.remote.dataos.candidateRevision(request, signal)
    return result.ok ? result.value : { status: 'unavailable' }
  }
  const save: Save = async (request, signal) => {
    const result = await ctx.remote.dataos.saveCandidate(request, signal)
    return result.ok ? result.value : { status: 'unavailable', authorized: false }
  }
  const listCandidates:ListCandidates=async(request,signal)=>{
    const result=await ctx.remote.dataos.listCandidates(request,signal)
    return result.ok?result.value:{status:'unavailable',authorized:false}
  }
  const recover: Recover = async (request, signal) => {
    const result = await ctx.remote.dataos.recoverCandidate(request, signal)
    return result.ok ? result.value : { status: 'unavailable' }
  }
  function Body(props: PropsRuntime<'sidebar.right.pane.tab'>) { return <PortBody {...props} validate={validate} revision={revision} save={save} recover={recover} listCandidates={listCandidates} followSessionWork={followSessionWork} sidebar={ctx.sidebarRight} relationsOnly={false}/> }
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab', key: id,
  }, Body)), 'dataos: native port body')
  function RelationsBody(props:PropsRuntime<'sidebar.right.pane.tab'>){return <PortBody {...props} validate={validate} revision={revision} save={save} recover={recover} listCandidates={listCandidates} followSessionWork={followSessionWork} sidebar={ctx.sidebarRight} relationsOnly={true}/>}
  ctx.effect(()=>ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register({name:'sidebar.right.pane.tab',key:relationId},RelationsBody)),'dataos: native relations body')
}
