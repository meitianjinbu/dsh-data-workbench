import {useCallback,useRef,useState,useSyncExternalStore,type ComponentProps} from 'react'
import {Button} from '@deepseek-ai/dsh-client-ui-primitives/client'
import {DockController,DockLayout,findTabPane,dockPaneIds,type DockLabels,type HalvesFit,type PaneId,type TabRecord} from '@deepseek-ai/dsh-client-ui-dockkit/client'
import {ContractWorkspace} from './ContractWorkspace.tsx'
import {DeclaredRelations} from './DeclaredRelations.tsx'
import {LifecyclePanel} from './LifecyclePanel.tsx'
import {lifecycleProjection} from './lifecycle-projection.ts'
import {canLocatePublishedField} from './relation-projection.ts'
import {projectDockKind,projectDockEditor,openProjectDockView} from './project-contract-dock.ts'
import type {WorkSuggestion} from './work-navigation.ts'
import css from './Workbench.module.css'
const labels:DockLabels={emptyPane:'打开契约工具',splitPane:'拆分工作区',splitPaneDisabled:'已达工作区上限',splitPaneNarrow:'窗口宽度不足',closeTab:'关闭契约工具标签',addTab:'打开契约工具',dockFloat:'停靠契约工具',closeFloat:'关闭浮动契约工具',dropZone:{center:'合并标签',left:'左侧对照',right:'右侧对照',top:'上方对照',bottom:'下方对照'}}
const noAdd=()=>false
const retain=()=>true
type EditorProps=Pick<ComponentProps<typeof ContractWorkspace>,'view'|'port'|'revision'|'validate'|'save'|'recover'|'listCandidates'|'onLeaveState'>
/** A true DockKit surface inside one already verified port lease. React retains
 * the editor precisely once across tab and host moves. No Session or new API.
 * Removing the authorized parent disposes every retained tab and floating body. */
export function ProjectContractDock({scope,...editorProps}:EditorProps&{scope:string}){
 const {port,view}=editorProps
 const [{dock,editor}]=useState(()=>{const dock=new DockController();dock.setExpanded(true);return {dock,editor:projectDockEditor(dock,scope)}})
 const snapshot=useSyncExternalStore(dock.subscribe,dock.getSnapshot,dock.getSnapshot)
 const [room,setRoom]=useState<ReadonlyMap<PaneId,HalvesFit>>(()=>new Map())
 const [lifecycle,setLifecycle]=useState(()=>lifecycleProjection(view,{kind:'baseline'},undefined))
 const [navigation,setNavigation]=useState<{pointer:string;revision:number}>()
 const [suggestion,setSuggestion]=useState<WorkSuggestion>()
 const serial=useRef(0)
 const pane=findTabPane(snapshot.state,editor)
 const openView=useCallback((kind:'relations'|'evidence',placement:'adjacent'|'float'='adjacent')=>{
  const editorPane=findTabPane(dock.getSnapshot().state,editor)
  openProjectDockView(dock,scope,kind,placement,room.get(editorPane.id)?.row===true)
 },[dock,editor,scope,room])
 const locate=useCallback((pointer:string)=>{
  if(!canLocatePublishedField(view.contract,view.contract,pointer))return
  dock.focusTab(editor)
  setNavigation({pointer,revision:++serial.current})
 },[dock,editor,view])
 const review=useCallback(()=>{
  dock.focusTab(editor)
  setSuggestion({id:'studio-review-'+(++serial.current),section:'review'})
 },[dock,editor])
 const renderTab=(tab:TabRecord)=>{
  const kind=projectDockKind(scope,tab)
  if(kind==='editor')return <div className={css.studioDockEditor}><ContractWorkspace {...editorProps} projectDockViews={{open:openView}} onLifecycleState={setLifecycle}
    {...(navigation?{navigationField:navigation.pointer}:{})} navigationRevision={navigation?.revision??0} {...(suggestion?{focusSuggestion:suggestion}:{})}
    tabVisible={pane.host==='float'||pane.activeTabId===editor}/></div>
  if(kind==='relations')return <div className={css.studioDockDetail}><DeclaredRelations workspace port={port} view={view}
   canLocate={pointer=>canLocatePublishedField(view.contract,view.contract,pointer)} onLocate={locate}/></div>
  if(kind==='evidence')return <div className={css.studioDockDetail}><LifecyclePanel section="verification" state={lifecycle} onDesign={review} onReview={review} onVerification={()=>{}}/></div>
  return null
 }
 const comparison=dockPaneIds(snapshot.state).length===2
 return <section aria-label="契约工具工作区" className={css.studioDock}>
  <div className={css.studioDockToolbar}>
   <Button variant="outline" size="sm" onClick={()=>dock.focusTab(editor)}>契约编辑</Button>
   <Button variant="outline" size="sm" onClick={()=>openView('relations')}>并排查看关系</Button>
   <Button variant="outline" size="sm" onClick={()=>openView('evidence')}>并排查看证据</Button>
   <Button variant="ghost" size="sm" onClick={()=>openView('relations','float')}>浮动关系</Button>
   <small aria-live="polite">{comparison?'双窗对照':snapshot.state.floats.length?'浮动工作窗':'标签工作区'}</small>
  </div>
  <div className={css.studioDockSurface}>
   <DockLayout state={snapshot.state} canSplit={snapshot.canSplit&&Object.keys(snapshot.state.tabs).length>1} canAddTab={noAdd}
    canCloseTab={id=>id!==editor} keepMounted={retain} renderTab={renderTab} intents={dock} labels={labels} onRoom={setRoom}
    renderTabMenuItems={(tab,dismiss)=>projectDockKind(scope,tab)!=='editor'&&projectDockKind(scope,tab)!==undefined?<button type="button" role="menuitem" className={css.evidenceMenuItem} onClick={()=>{dismiss();dock.floatTab(tab.id)}}>浮动此工具</button>:null}
    dropZones="horizontal" hideSplitWhenBlocked/>
  </div>
 </section>
}
