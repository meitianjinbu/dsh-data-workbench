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
