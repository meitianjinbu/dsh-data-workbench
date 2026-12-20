import {useCallback,useState,useLayoutEffect,useRef,useSyncExternalStore,type ReactNode} from 'react'
import {DockController,DockLayout,dockPaneIds,findTabPane,type DockLabels,type HalvesFit,type PaneId,type TabId,type TabRecord} from '@deepseek-ai/dsh-client-ui-dockkit/client'
import {compareEvidence,evidenceContentId,evidenceKind,openEvidence,type EvidenceKind,type EvidenceScope} from './delivery-dock.ts'
import css from './Workbench.module.css'

const labels:DockLabels={emptyPane:'从上方打开证据',splitPane:'拆分证据窗',splitPaneDisabled:'证据窗已达上限',splitPaneNarrow:'窗口宽度不足',closeTab:'关闭证据标签',addTab:'打开证据',dockFloat:'停靠证据窗',closeFloat:'关闭浮动证据窗',dropZone:{center:'合并标签',left:'左侧对照',right:'右侧对照',top:'上方对照',bottom:'下方对照'}}
const noAdd=()=>false
/** A product-owned, Session-independent DockKit surface. Mounted only by the
 * authorized evidence view; removing that view also destroys its floats.
 * The controller stores layout identity, never records or permission. */
export function DeliveryEvidenceDock({scope,renderEvidence,navigation}:{scope:EvidenceScope;renderEvidence:(kind:EvidenceKind)=>ReactNode;navigation?:{kind:EvidenceKind;sequence:number}}){
 const [dock]=useState(()=>{const instance=new DockController({closeEmptyPanes:true});instance.setExpanded(true);openEvidence(instance,scope,'handoff');return instance})
 const surface=useRef<HTMLDivElement>(null)
 const {projectId,demandId,revision}=scope
 useLayoutEffect(()=>{
  if(navigation)openEvidence(dock,{projectId,demandId,revision},navigation.kind)
 },[dock,projectId,demandId,revision,navigation?.kind,navigation?.sequence])
 const snapshot=useSyncExternalStore(dock.subscribe,dock.getSnapshot,dock.getSnapshot)
 const [room,setRoom]=useState<ReadonlyMap<PaneId,HalvesFit>>(()=>new Map())
 const panes=dockPaneIds(snapshot.state)
 const active=dock.activeDockPaneId()
 const handoff=Object.values(snapshot.state.tabs).find(t=>t.contentId===evidenceContentId(scope,'handoff'))
 const verification=Object.values(snapshot.state.tabs).find(t=>t.contentId===evidenceContentId(scope,'verification'))
 const handoffPane=handoff?findTabPane(snapshot.state,handoff.id).id:active
 const compared=!!handoff&&!!verification&&findTabPane(snapshot.state,handoff.id).host==='dock'&&findTabPane(snapshot.state,verification.id).host==='dock'&&handoffPane!==findTabPane(snapshot.state,verification.id).id
 const canCompare=!snapshot.state.floats.length&&(compared||room.get(handoffPane)?.row===true)
 const renderTab=useCallback((tab:TabRecord)=>{const kind=evidenceKind(scope,tab);return kind?<div className={css.evidenceDockBody}>{renderEvidence(kind)}</div>:null},[scope,renderEvidence])
 function floatEvidence(tabId:TabId){
  const bounds=surface.current?.getBoundingClientRect()
  if(!bounds||bounds.width<240||bounds.height<140){dock.floatTab(tabId);return}
  const width=Math.min(460,bounds.width-16)
  const height=Math.min(340,bounds.height)
  const x=Math.max(8,bounds.right-width-8)
  const y=Math.max(8,Math.min(bounds.top+8,window.innerHeight-height-8))
  dock.floatTab(tabId,{x,y,width,height})
 }
 return <section aria-label="交付证据对照工作区" className={css.evidenceDesk}>
  <div className={css.evidenceDeskTools}>
   <button type="button" onClick={()=>openEvidence(dock,scope,'handoff')}>打开组件交接</button>
   <button type="button" onClick={()=>openEvidence(dock,scope,'verification')}>打开消费验收</button>
   <button type="button" disabled={!canCompare||compared} onClick={()=>compareEvidence(dock,scope,room.get(handoffPane)?.row===true)}>并排对照</button>
   <span aria-live="polite" className={css.evidenceDeskState}>{compared?'并排查看':snapshot.state.floats.length?'浮动证据窗已打开':'标签查看'}</span>
  </div>
  <div ref={surface} className={css.evidenceDockSurface}>
   <DockLayout state={snapshot.state} canSplit={snapshot.canSplit&&panes.length<2&&!!handoff&&!!verification}
     canAddTab={noAdd} renderTabMenuItems={(tab,dismiss)=><button type="button" role="menuitem" className={css.evidenceMenuItem} onClick={()=>{dismiss();floatEvidence(tab.id)}}>浮动此证据</button>} intents={dock} labels={labels} renderTab={renderTab} onRoom={setRoom} dropZones="horizontal" hideSplitWhenBlocked/>
  </div>
 </section>
}
