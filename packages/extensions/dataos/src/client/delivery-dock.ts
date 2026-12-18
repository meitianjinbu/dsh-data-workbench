import {findTabPane,type DockController,type TabRecord,type TabId} from '@deepseek-ai/dsh-client-ui-dockkit/client'

export interface EvidenceScope {projectId:string;demandId:string;revision:number}
export type EvidenceKind='handoff'|'verification'
export const evidenceTitles:Readonly<Record<EvidenceKind,string>>={handoff:'组件交接',verification:'消费验收'}
/** Layout identity only. Never an authorization, component state, or resource address. */
export function evidenceContentId(scope:EvidenceScope,kind:EvidenceKind):string{
 return JSON.stringify([scope.projectId,scope.demandId,scope.revision,kind])
}
/** The embedding owns the allowed body kinds and exact current scope. */
export function evidenceKind(scope:EvidenceScope,tab:TabRecord):EvidenceKind|undefined{
 const kind=tab.kind
 return (kind==='handoff'||kind==='verification')&&tab.contentId===evidenceContentId(scope,kind)?kind:undefined
}
export function openEvidence(dock:DockController,scope:EvidenceScope,kind:EvidenceKind):TabId{
 return dock.openContent({kind,contentId:evidenceContentId(scope,kind),title:evidenceTitles[kind]})
}
/** Explicit, user-directed comparison only. Geometry comes from DockKit's room rule.
 * Floating panes remain under the user's control; do not move or duplicate them.
 */
export function compareEvidence(dock:DockController,scope:EvidenceScope,room:boolean):boolean{
 if(dock.getSnapshot().state.floats.length)return false
 const handoff=openEvidence(dock,scope,'handoff')
 const verification=openEvidence(dock,scope,'verification')
 const state=dock.getSnapshot().state
 const left=findTabPane(state,handoff),right=findTabPane(state,verification)
 if(left.id!==right.id)return true
 return room&&dock.getSnapshot().canSplit&&dock.dropTab(verification,left.id,'right')
}
