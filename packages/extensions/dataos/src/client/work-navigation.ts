import {governanceReference,type GovernanceTarget} from '../governance-reference.ts'
import type {QuoteSummary} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { resolveFocus,type WorkFocus,type FocusContext,type WorkSection } from './focus.ts'
import { inspectContract,record,type PortView } from './contract-view.ts'
import { parsePortAddress } from './address.ts'

/** This navigation envelope is presentation-only and may be restored from untrusted UI state. */
export interface FocusNavigationParams { dataosFocus:WorkFocus;dataosOpen?:'explicit' }
export interface WorkSuggestion { id:string;section:WorkSection;pointer?:string }
export function verifiedSuggestion(params:unknown,context:Pick<FocusContext,'sessionId'|'address'|'baseHash'>,document:Record<string,unknown>):WorkSuggestion|undefined {
 if(!record(params))return undefined
 const focus=params.dataosFocus
 if(resolveFocus(focus,{...context,dirty:false},new Set())!=='suggest')return undefined
 // resolveFocus validates the envelope; deliberately never supplies activeAuthorized.
 const value=focus as WorkFocus
 if(value.pointer!==undefined){
  if(value.section!=='structure'||!inspectContract(document).fields.some(f=>f.pointer===value.pointer))return undefined
  return {id:value.requestId,section:value.section,pointer:value.pointer}
 }
 return {id:value.requestId,section:value.section}
}
/** A first, visible native tab open may honor the user's explicit card action.
 * Subsequent navigation, restored tabs and unsolicited AI hints stay suggestions.
 * The marker only selects a presentation, after scope and resource checks.
 */
export function initialToolOpen(params:unknown,context:Pick<FocusContext,'sessionId'|'address'|'baseHash'>,document:Record<string,unknown>,revision:number,visible:boolean):WorkSuggestion|undefined {
 if(!visible||revision!==1||!record(params)||params.dataosOpen!=='explicit'||!record(params.dataosFocus)||params.dataosFocus.mode!=='suggest')return undefined
 const suggestion=verifiedSuggestion(params,context,document)
 return suggestion?.pointer===undefined?suggestion:undefined
}
/** Agent tool card creates an explicit user-open navigation hint, not a permission or command. */
export function makeToolFocus(sessionId:string,address:string,baseHash:string,section:WorkSection,requestId:string):FocusNavigationParams|undefined {
 const focus:WorkFocus={kind:'dataos-object',sessionId,address,baseHash,section,requestId,mode:'suggest'}
 return resolveFocus(focus,{sessionId,address,baseHash,dirty:false},new Set())==='suggest'?{dataosFocus:focus,dataosOpen:'explicit'}:undefined
}
/** Minimal published reference for the user's next prompt. Never includes local draft or contract payload. */
export function investigationQuote(address:string,view:PortView,pointer?:string):string|undefined {
 const port=parsePortAddress(address)
 if(!port||port.portId!==view.port.id||! /^[a-f0-9]{64}$/.test(view.contractRef.contentHash))return undefined
 if(pointer!==undefined&&!inspectContract(view.contract).fields.some(f=>f.pointer===pointer))return undefined
 return JSON.stringify({kind:'DataOSPublishedReference',address,contractId:view.contractRef.id,contractVersion:view.contractRef.version,baseHash:view.contractRef.contentHash,...(pointer===undefined?{}:{fieldPointer:pointer})})
}

/** A human-selected investigation target, not an action or a grant.
 * Consumers must load current authorized demand state and revalidate revision. */
export function analysisQuote(work:import('../types.ts').AssignedWork,snapshot:import('../types.ts').AnalysisSnapshot,sessionId:string,issueId?:string):string|undefined{
 if(!work.sessionId||work.sessionId!==sessionId||snapshot.sessionId!==sessionId||work.demandId!==snapshot.demandId||work.projectId!==snapshot.projectId||snapshot.revision<work.revision||snapshot.authorized!==false)return undefined
 if(issueId!==undefined&&!snapshot.issues.some(issue=>issue.id===issueId&&!issue.stale))return undefined
 return JSON.stringify({kind:'DataOSAnalysisReference',demandId:snapshot.demandId,projectId:snapshot.projectId,sessionId,aggregateRevision:snapshot.revision,...(issueId===undefined?{}:{issueId}),authorized:false})
}


/** The summary belongs to the user's selected draft, never to the model-visible reference or authorization. */
export interface WorkQuoteReference {text:string;summary:QuoteSummary}

/** Produce a readable preview from the same verified published object used by the exact reference.
 * @param address - Current published resource address.
 * @param view - Verified published port view.
 * @param pointer - Optional exact published field.
 * @returns Draft reference and local presentation, or no reference for an invalid target.
 */
export function publishedQuoteReference(address:string,view:PortView,pointer?:string):WorkQuoteReference|undefined{
 const text=investigationQuote(address,view,pointer)
 if(!text)return undefined
 const field=pointer===undefined?undefined:inspectContract(view.contract).fields.find(f=>f.pointer===pointer)
 const version='v'+view.contractRef.version
 return {text,summary:{label:(field?'字段':'契约')+' · '+version,title:view.productName+' / '+view.port.id,
  detail:'契约 '+view.contractRef.id+' · '+version,body:field?field.object+' / '+field.name:view.productName}}
}

/** Produce a readable preview only from the freshly authorized investigation snapshot.
 * @param work - Exact work assignment.
 * @param snapshot - Current investigation version.
 * @param sessionId - Exact native Session.
 * @param issueId - Optional selected current issue.
 * @returns Draft reference and local presentation; no reference for an unrelated or stale target.
 */
export function analysisQuoteReference(work:import('../types.ts').AssignedWork,snapshot:import('../types.ts').AnalysisSnapshot,sessionId:string,issueId?:string):WorkQuoteReference|undefined{
 const text=analysisQuote(work,snapshot,sessionId,issueId)
 if(!text)return undefined
 const issue=issueId===undefined?undefined:snapshot.issues.find(i=>i.id===issueId)
 return {text,summary:{label:(issue?'问题':'需求')+' · r'+snapshot.revision,title:work.title,
  detail:'项目 '+snapshot.projectId+' · 调查版本 r'+snapshot.revision,body:issue?.question??work.title}}
}

/** User-readable draft for a version-pinned governance reference. */
export function governanceQuoteReference(work:import('../types.ts').AssignedWork,snapshot:import('../types.ts').AnalysisSnapshot,sessionId:string,target:GovernanceTarget):WorkQuoteReference|undefined{
 const reference=governanceReference(work,snapshot,sessionId,target)
 if(!reference)return undefined
 const repair=target.kind==='repair'
 return {text:JSON.stringify(reference),summary:{label:(repair?'修复对象':'验收反例')+' · r'+reference.verificationRevision,title:repair?target.componentId:work.title,detail:'项目 '+reference.projectId+' · 基线 r'+reference.agreementRevision,body:repair?'当前待修复组件 · 验收 r'+reference.verificationRevision:'历史消费验收 · r'+reference.verificationRevision}}
}
