import {lazy,Suspense,useEffect,useLayoutEffect,useMemo,useRef,useCallback,useState,useSyncExternalStore} from 'react'
import {Button,Tag,JsonTree} from '@deepseek-ai/dsh-client-ui-primitives/client'
import {DockController,DockLayout,dockPaneIds,findTabPane,type DockLabels,type HalvesFit,type PaneId,type TabRecord} from '@deepseek-ai/dsh-client-ui-dockkit/client'
import {decodeProfessionalWork,decodeProfessionalFocus,decodeProfessionalReviewState,professionalWorkKey,professionalInputTitle,canUseProfessionalPlatformRole} from '../professional-work.ts'
import type {ProfessionalWorkFrame,ProfessionalWorkItem,ProfessionalPlatformTarget} from '../types.ts'
import {observeAuthorizedWork,type ProfessionalWorkFollower} from './authorized-work-stream.ts'
import {PlatformPage,type OpenPlatformPage} from './PlatformPage.tsx'
import type {VerifyPlatformLaunch} from './platform-launch.ts'
import {ProfessionalDelegation,type SubmitProfessionalReview,type StopProfessionalReview} from './ProfessionalDelegation.tsx'
import {OperationsReadiness} from './OperationsReadiness.tsx'
import {DevelopmentInput,type ObligationFocus} from './DevelopmentInput.tsx'
import {projectProfessionalRelations,decodeBoundDevelopmentInput,projectProfessionalQueue,projectProfessionalReview,professionalRole} from './professional-context.ts'
import {ProfessionalReview} from './ProfessionalReview.tsx'
import css from './Workbench.module.css'
export {professionalRole} from './professional-context.ts'
type GrantOccurrence={fingerprint:string;sequence:number}
type ProfessionalObservation={frame:ProfessionalWorkFrame|undefined;occurrences:ReadonlyMap<string,GrantOccurrence>}
export function useProfessionalWork(follow:ProfessionalWorkFollower,enabled:boolean){
 const [projection,setProjection]=useState<ProfessionalObservation>({frame:undefined,occurrences:new Map()})
 const [seen,setSeen]=useState(false)
 const [revision,setRevision]=useState(0)
 const current=useRef<ReadonlyMap<string,GrantOccurrence>>(new Map()),sequence=useRef(0)
 const clear=useCallback((frame?:ProfessionalWorkFrame)=>{
  current.current=new Map();setProjection({frame,occurrences:current.current})
 },[])
 useEffect(()=>{
  clear()
  if(!enabled)return
  const controller=new AbortController()
  observeAuthorizedWork(follow,controller.signal,()=>clear(),raw=>{
   const next=decodeProfessionalWork(raw)
   if(next?.status!=='available'){clear({status:'unavailable'});return false}
   const occurrences=new Map<string,GrantOccurrence>()
   for(const item of next.items){
    const key=professionalWorkKey(item),fingerprint=JSON.stringify([item.ownerRole,item.platformTargets??[]])
    const old=current.current.get(key)
    occurrences.set(key,old?.fingerprint===fingerprint?old:{fingerprint,sequence:++sequence.current})
   }
   current.current=occurrences
   setProjection({frame:next,occurrences});setSeen(true)
   return true
  },()=>clear({status:'unavailable'}))
  return()=>controller.abort()
 },[follow,enabled,revision,clear])
 return {frame:enabled?projection.frame:undefined,seen:enabled&&seen,occurrences:projection.occurrences,refresh:()=>{clear();if(follow.refresh)follow.refresh();else setRevision(v=>v+1)}}
}
const RelationCanvas=lazy(()=>import('./RelationCanvas.tsx').then(module=>({default:module.RelationCanvas})))
const labels:DockLabels={emptyPane:'打开交付工具',splitPane:'拆分工作窗',splitPaneDisabled:'工作窗已达上限',splitPaneNarrow:'窗口宽度不足',closeTab:'关闭交付工具',addTab:'打开交付工具',dockFloat:'停靠工具',closeFloat:'关闭浮动工具',dropZone:{center:'合并标签',left:'左侧对照',right:'右侧对照',top:'上方对照',bottom:'下方对照'}}
const treeLabels={copyValue:'复制值',copyJson:'复制 JSON',copyPath:'复制路径',copyPrettyJson:'复制格式化 JSON',copyCompactJson:'复制紧凑 JSON',copied:'已复制',copyFailed:'复制失败',collapseNode:'折叠',expandNode:'展开',copyButtonTitle:(action:string)=>action}
const statuses={HANDED_OFF:'已交接',INVALIDATED:'待修复',REHANDED_OFF:'已重新交接'}
const types:Record<string,string>={DATASET:'数据集',METRIC:'指标',API:'数据 API',PUSH_SERVICE:'推送服务',BI_DASHBOARD:'BI 看板',APPLICATION_FEATURE:'应用功能',DATA_EXPORT:'数据导出',AGENT_CAPABILITY:'Agent 能力'}
const titles={spec:'交付规格',evidence:'交接证据',input:'交付输入',relations:'交付关系',operate:'运行前核查'} as const
type Kind=keyof typeof titles
function toolTitle(item:ProfessionalWorkItem,kind:Kind):string{
 if(kind==='input')return professionalInputTitle(item.ownerRole)
 if(kind==='spec'&&item.ownerRole==='DATA_OWNER')return '责任核查'
 return titles[kind]
}
function workspaceTitle(roles:readonly string[]):string{
 if(roles.every(role=>role==='DATA_OPS'))return '运维交接'
 if(roles.every(role=>role==='DATA_OWNER'))return '数据责任工作'
 return '接收交付'
}
function workTabKey(item:ProfessionalWorkItem,kind:Kind){return JSON.stringify([professionalWorkKey(item),kind])}
function validKind(item:ProfessionalWorkItem,tab:TabRecord):Kind|undefined{
 const k=tab.kind
 if((k==='spec'||k==='evidence'||k==='input'||k==='relations'||k==='operate'&&item.ownerRole==='DATA_OPS')&&tab.contentId===workTabKey(item,k))return k
}
const noAdd=()=>false
function platformTabTitle(item:ProfessionalWorkItem,target:ProfessionalPlatformTarget){
 if(item.platformTargets?.filter(t=>t.platform===target.platform).length!==1)return target.label
 const platform=target.platform==='DATAWORKS'?'DataWorks':'Flink'
 return platform+' · '+(item.ownerRole==='DATA_OPS'?'运维':'研发')
}
function platformKey(item:ProfessionalWorkItem,target:ProfessionalPlatformTarget){return JSON.stringify([professionalWorkKey(item),'platform',target.id,target.url])}
const actions:Record<string,string>={CREATE:'新建',UPDATE:'变更',MODIFY:'变更',EXTEND:'扩展',CONFIGURE:'配置',REUSE:'复用'}
const scopes:Record<string,string>={DEVELOPMENT:'研发',DATA:'数据研发',SERVICE:'服务研发',BI:'BI 研发',APPLICATION:'应用研发',FULFILLMENT:'交付',NONE:'无需研发',CONFIGURATION:'配置',OPERATIONS:'运维',CONSUMPTION:'消费'}
function Specification({json}:{json:string}){
 const data=JSON.parse(json) as unknown
 if(data===null||typeof data!=='object')return <p role="status">交付规格不可用。</p>
 const fields=!Array.isArray(data)?Object.entries(data).filter(([key,v])=>key!=='type'&&v!==null&&['string','number','boolean'].includes(typeof v)): []
 const fieldLabels:Record<string,string>={name:'名称',description:'说明',title:'标题',grain:'粒度',owner:'负责人',definition:'定义',schemaRef:'结构引用',sourceBindings:'来源绑定',calculation:'计算逻辑',quality:'质量要求',access:'权限约定',freshness:'时效',semanticRef:'语义引用',semanticRefs:'语义引用',exceptions:'异常规则',protocol:'协议',request:'请求',response:'响应',auth:'认证',errors:'错误',performance:'性能',compatibility:'兼容性',trigger:'触发条件',recipient:'接收方',message:'消息',deduplication:'去重',retry:'重试',compensation:'补偿',layout:'布局',filters:'筛选',drilldown:'下钻',refresh:'刷新频率',failureDisplay:'失败呈现',behavior:'功能行为',interaction:'交互',states:'状态',dataDependencies:'数据依赖',failureHandling:'异常处理',scope:'范围',snapshot:'快照',format:'格式',retention:'保留',invocation:'调用',applicability:'适用范围',evaluation:'评估'}
 return <><h3>组件规格</h3>{fields.length>0&&<dl className={css.professionalFields}>{fields.map(([key,value])=><div key={key}><dt>{fieldLabels[key]??key}</dt><dd>{String(value)}</dd></div>)}</dl>}<details open={!fields.length}><summary>原始规格</summary><JsonTree label="组件规格" data={data} labels={treeLabels}/></details></>
}
function HashValue({value}:{value:string}){return <details><summary><code>{value.slice(0,12)}…</code></summary><code>{value}</code></details>}
function ComponentDesk({item,openPlatform,verifyPlatform,submitReview,stopReview,onFocus,focused,active,onExit,onRefresh}:{item:ProfessionalWorkItem;openPlatform?:OpenPlatformPage;verifyPlatform?:VerifyPlatformLaunch;submitReview?:SubmitProfessionalReview;stopReview?:StopProfessionalReview;onFocus:()=>void;focused:boolean;active:boolean;onExit:()=>void;onRefresh:()=>void}){
 const operations=item.ownerRole==='DATA_OPS'
 const platforms=canUseProfessionalPlatformRole(item.ownerRole)?item.platformTargets:undefined
 const inputTitle=professionalInputTitle(item.ownerRole)
 const specAction=item.ownerRole==='DATA_OWNER'?'责任核查':'查看规格'
 const focus=decodeProfessionalFocus(item.focusSuggestion,item)
 const review=decodeProfessionalReviewState(item.review,item)
 const boundInput=useMemo(()=>decodeBoundDevelopmentInput(item),[item])
 const [{dock,anchor}]=useState(()=>{const dock=new DockController({closeEmptyPanes:true});dock.setExpanded(true);const kind=operations?'operate':'spec';const anchor=dock.openContent({kind,title:toolTitle(item,kind),contentId:workTabKey(item,kind)});return {dock,anchor}})
 const snapshot=useSyncExternalStore(dock.subscribe,dock.getSnapshot,dock.getSnapshot)
 const [room,setRoom]=useState<ReadonlyMap<PaneId,HalvesFit>>(()=>new Map())
 const [obligationFocus,setObligationFocus]=useState<ObligationFocus>()
 const graph=useMemo(()=>projectProfessionalRelations(item),[item])
 function open(kind:Kind){
  if(kind==='input'&&!boundInput||kind==='operate'&&!operations)return
  const state=dock.getSnapshot().state
  const existing=Object.values(state.tabs).some(tab=>tab.kind===kind&&tab.contentId===workTabKey(item,kind))
  const source=findTabPane(state,anchor)
  const id=dock.openContent({kind,title:toolTitle(item,kind),contentId:workTabKey(item,kind),paneId:source.host==='dock'?source.id:dock.activeDockPaneId()})
  if(kind==='spec'||kind==='operate')return
  if(kind==='relations'){onFocus();return}
  if(existing)return // focusing an existing tool must respect the user's pane/float placement
  const current=dock.getSnapshot().state,target=findTabPane(current,id)
  if(source.host!=='dock'||target.host==='float'||target.id!==source.id)return
  const other=dockPaneIds(current).find(p=>p!==source.id)
  if(other)dock.dropTab(id,other,'center')
  else if(room.get(source.id)?.row&&dock.getSnapshot().canSplit)dock.dropTab(id,source.id,'right')
 }
 function locateObligation(id:string){
  const input=boundInput
  if((!operations&&!projectProfessionalReview(item))||!input||input.obligations.filter(o=>o.id===id).length!==1)return
  setObligationFocus(previous=>({id,inputId:input.id,inputRevision:input.revision,subjectHash:item.subjectHash,sequence:(previous?.sequence??0)+1}))
  open('input')
 }
 function launchPlatform(target:ProfessionalPlatformTarget){
  const source=findTabPane(dock.getSnapshot().state,anchor)
  dock.openContent({kind:'platform',title:platformTabTitle(item,target),contentId:platformKey(item,target),paneId:source.host==='dock'?source.id:dock.activeDockPaneId()})
  onFocus()
 }
 const render=(tab:TabRecord)=>{
  const target=tab.kind==='platform'?platforms?.find(t=>platformKey(item,t)===tab.contentId):undefined
  if(target)return <PlatformPage item={item} target={target} active={active&&findTabPane(snapshot.state,tab.id).activeTabId===tab.id} {...(openPlatform?{openPlatform}:{})} {...(verifyPlatform?{verifyPlatform}:{})}/>
  const kind=validKind(item,tab)
  if(kind==='operate')return <div className={css.professionalPane}><OperationsReadiness item={item} onLocateObligation={locateObligation}/></div>
  if(kind==='spec')return <div className={css.professionalPane}><header><strong>{types[item.componentType]??item.componentType}</strong><Tag tone="neutral">{actions[item.action]??item.action} · {scopes[item.workScope]??item.workScope}</Tag></header>
   {!operations&&<ProfessionalReview item={item} onLocateObligation={locateObligation}/>}
   <Specification json={item.specificationJson}/>
   <h3>依赖组件</h3>{item.dependencyIds.length?<ul>{item.dependencyIds.map(id=><li key={id}>{id}</li>)}</ul>:<p>交接记录未声明依赖组件。</p>}
   {operations&&!boundInput&&<small>当前交接未包含可核对的完整标准交付输入包。</small>}
  </div>
  if(kind==='input')return <div className={css.professionalPane}><DevelopmentInput item={item} {...(obligationFocus?{focus:obligationFocus}:{})}/></div>
  if(kind==='relations')return <div className={css.professionalCanvas}><Suspense fallback={<p role="status">正在载入关系画布…</p>}><RelationCanvas graph={graph} workspace professional canLocate={p=>p==='spec'||p==='evidence'||p==='input'&&!!boundInput} onLocate={p=>{if(p==='spec'||p==='evidence'||p==='input'&&boundInput)open(p)}}/></Suspense></div>
  if(kind==='evidence')return <div className={css.professionalPane}><header><strong>交接依据</strong><Tag tone={item.state==='INVALIDATED'?'warning':'info'}>{statuses[item.state]}</Tag></header><dl className={css.professionalEvidence}>
    <div><dt>归属项目</dt><dd>{item.projectId}</dd></div><div><dt>需求</dt><dd>{item.demandId}</dd></div><div><dt>需求当前修订</dt><dd>r{item.aggregateRevision}</dd></div><div><dt>责任角色</dt><dd>{professionalRole(item.ownerRole)}</dd></div><div><dt>交付基线</dt><dd><HashValue value={item.agreementHash}/></dd></div><div><dt>交接内容摘要</dt><dd><HashValue value={item.subjectHash}/></dd></div></dl>
    <small>已核对接收人、当前项目成员资格与角色。本记录是交接依据，不是独立验收结论或执行授权。</small></div>
  return null
 }
 return <section className={css.professionalDesk} aria-label="组件交付工作区">
  <header className={css.professionalDetailHead}><div><small>{item.projectId} / {item.title}</small><h2>{item.componentId}</h2></div><div className={css.professionalActions}><Tag tone={item.state==='INVALIDATED'?'warning':'info'}>{statuses[item.state]}</Tag>{focused&&<><Button size="sm" variant="outline" onClick={onRefresh}>刷新交付</Button><Button size="sm" variant="outline" onClick={onExit}>退出沉浸</Button></>}</div></header>
  {item.state==='INVALIDATED'&&<div className={css.professionalAlert} role="status">交接已失效 · 需修复并重新验收。以下保留原交接规格供核查。</div>}
  {item.state==='REHANDED_OFF'&&<div className={css.professionalAlert}>已有重新交接记录。以下仅展示原始交接，不推断新执行授权。</div>}
  <div className={css.professionalToolbar}>
   <div role="group" aria-label="交付核查工具">{operations&&<Button size="sm" variant="primary" onClick={()=>open('operate')}>运行前核查</Button>}<Button size="sm" variant={!operations?'primary':'outline'} onClick={()=>open('spec')}>{specAction}</Button><Button size="sm" variant="outline" disabled={!boundInput} onClick={()=>open('input')}>{inputTitle}</Button><Button size="sm" variant="outline" onClick={()=>open('evidence')}>查看交接证据</Button><Button size="sm" variant="outline" onClick={()=>open('relations')}>交付关系</Button></div>
   {active&&focus&&(!review||review.status==='READY'||review.status==='ADVISED')&&<div role="group" aria-label="AI 核查建议"><Button size="sm" variant="outline" onClick={()=>{if(focus.obligationId)locateObligation(focus.obligationId);else open(focus.target)}}>AI 建议：{focus.obligationId?'定位契约义务':focus.target==='input'?inputTitle:focus.target==='spec'?specAction:focus.target==='evidence'?'查看交接证据':focus.target==='relations'?'查看交付关系':'运行前核查'}</Button></div>}
   {platforms&&platforms.length>0&&<div role="group" aria-label="专业平台工具">{platforms.map(target=><Button key={target.id} size="sm" variant="outline" onClick={()=>launchPlatform(target)}>打开 {target.label}</Button>)}</div>}
  </div>
  {review&&submitReview&&<ProfessionalDelegation key={JSON.stringify(review.reference)} review={review} submit={submitReview} {...(stopReview?{stop:stopReview}:{})}/>}
  <div className={css.professionalDock}><DockLayout active={active} state={snapshot.state} canSplit={snapshot.canSplit&&Object.keys(snapshot.state.tabs).length>1} canAddTab={noAdd} canCloseTab={id=>id!==anchor} keepMounted={()=>true} renderTab={render} intents={dock} labels={labels} onRoom={setRoom}
   renderTabMenuItems={(tab,dismiss)=>tab.id!==anchor?<button type="button" role="menuitem" className={css.evidenceMenuItem} onClick={()=>{dismiss();dock.floatTab(tab.id)}}>{tab.kind==='platform'?'浮动平台工作窗':tab.kind==='relations'?'浮动关系画布':'浮动证据窗'}</button>:null} dropZones="horizontal" hideSplitWhenBlocked/></div>
 </section>
}
// Keep a small, explicit working set. A component identity is not its grant
// occurrence: an interrupted or changed authorization must never revive tools.
const residentLimit=3
type DeskGrant={key:string;grant:string}
type DeskState={selected:string|undefined;opened:DeskGrant[]}
function reconcileDesks(state:DeskState,grants:ReadonlyMap<string,DeskGrant>):DeskState{
 const selected=state.selected&&grants.has(state.selected)?state.selected:undefined
 const opened=state.opened.flatMap(previous=>{
  const current=grants.get(previous.key)
  if(!current)return []
  if(current.grant===previous.grant)return [previous]
  // A still-selected item may show its new, clean desk; never reopen an
  // inactive desk in a different authorization occurrence.
  return current.key===selected?[current]:[]
 })
 if(selected===state.selected&&opened.length===state.opened.length&&opened.every((entry,i)=>entry===state.opened[i]))return state
 return {selected,opened}
}
export function ProfessionalWork({work,openPlatform,verifyPlatform,submitReview,stopReview,onImmersiveChange}:{work:ReturnType<typeof useProfessionalWork>;openPlatform?:OpenPlatformPage;verifyPlatform?:VerifyPlatformLaunch;submitReview?:SubmitProfessionalReview;stopReview?:StopProfessionalReview;onImmersiveChange?:(active:boolean)=>void}){
 const [focused,setFocused]=useState(false)
 const [desks,setDesks]=useState<DeskState>({selected:undefined,opened:[]})
 const [query,setQuery]=useState('')
 const [repairOnly,setRepairOnly]=useState(false)
 const [limitBlocked,setLimitBlocked]=useState(false)
 const frame=work.frame
 const roster=frame?.status==='available'?frame.items:[]
 const byKey=new Map(roster.map(item=>[professionalWorkKey(item),item]))
 const grants=new Map(roster.map(item=>{
  const key=professionalWorkKey(item)
  return [key,{key,grant:JSON.stringify([key,item.ownerRole,item.platformTargets??[],work.occurrences.get(key)?.sequence])}] as const
 }))
 // Derive the renderable set before any effect runs, so unauthorized hidden
 // pages disappear in the same commit as the visible roster.
 const resident=reconcileDesks(desks,grants)
 useLayoutEffect(()=>{if(resident!==desks)setDesks(resident)},[resident,desks])
 const selected=resident.selected
 const current=selected?byKey.get(selected):undefined
 const activeFocus=Boolean(focused&&current)
 function select(key:string){
  const grant=grants.get(key)
  if(!grant)return
  if(resident.opened.some(d=>d.key===key)){
   setDesks({...resident,selected:key});setLimitBlocked(false);return
  }
  if(resident.opened.length>=residentLimit){setLimitBlocked(true);return}
  setDesks({selected:key,opened:[...resident.opened,grant]});setLimitBlocked(false)
 }
 function close(key:string){
  const opened=resident.opened.filter(d=>d.key!==key)
  setDesks({opened,selected:selected===key?opened.at(-1)?.key:selected});setLimitBlocked(false)
 }
 useLayoutEffect(()=>{
  if(!activeFocus){if(focused)setFocused(false);return}
  onImmersiveChange?.(true)
  return()=>onImmersiveChange?.(false)
 },[activeFocus,focused,onImmersiveChange])
 if(frame?.status!=='available')return <section className={css.panel} aria-label="专业交付工作"><p role="status">{frame?'专业交付权限不可用。':'正在读取授权组件…'}</p><Button variant="outline" onClick={work.refresh}>刷新交付</Button></section>
 if(frame.eligibleRoles)return <section className={css.professionalWorkspace} aria-label="专业交付工作">
  <header className={css.professionalHead}><div><h2>{workspaceTitle(frame.eligibleRoles)}</h2><small>{frame.eligibleRoles.map(professionalRole).join(' · ')}</small></div><Button variant="outline" size="sm" onClick={work.refresh}>刷新交付</Button></header>
  <div className={css.professionalBlank}><strong role="status">当前没有已分配的交付组件</strong><p>收到交接后会自动显示在此处。</p></div>
 </section>
 const repairs=frame.items.filter(item=>item.state==='INVALIDATED').length
 const items=projectProfessionalQueue(frame.items,query,repairOnly)
 const selectedFiltered=!!current&&!items.some(item=>professionalWorkKey(item)===selected)
 const labelFor=(item:ProfessionalWorkItem)=>{
  const peers=roster.filter(row=>row.componentId===item.componentId)
  if(peers.length===1)return item.componentId
  const scope=item.componentId+' · '+item.projectId+' / '+item.demandId
  return peers.filter(row=>row.projectId===item.projectId&&row.demandId===item.demandId).length===1?scope:scope+' · '+item.subjectHash.slice(0,12)
 }
 return <section className={css.professionalWorkspace} data-immersive={activeFocus||undefined} aria-label="专业交付工作">
  {!activeFocus&&<header className={css.professionalHead}><div><h2>{workspaceTitle(frame.items.map(item=>item.ownerRole))}</h2><small>{frame.items.length} 个已授权组件 · {repairs} 个待修复{frame.hasMore?' · 仅显示前 50 项':''}</small></div><div className={css.professionalActions}>{current&&<Button variant="outline" size="sm" onClick={()=>setFocused(true)}>聚焦工作区</Button>}<Button variant="outline" size="sm" onClick={work.refresh}>刷新交付</Button></div></header>}
  <div className={css.professionalGrid} data-focus={activeFocus}>
   {!activeFocus&&<aside className={css.professionalList} aria-label="组件工作清单">
    {resident.opened.length>0&&<section className={css.residentDesks} aria-label="已打开工作区"><header>已打开 <span>{resident.opened.length}/{residentLimit}</span></header>{resident.opened.map(d=>{
     const item=byKey.get(d.key)!
     const label=labelFor(item)
     return <div key={d.grant} className={css.residentDeskRow} data-active={d.key===selected||undefined}><button type="button" aria-label={'切换已打开工作区 '+label} aria-pressed={d.key===selected} title={label} onClick={()=>select(d.key)}>{label}</button><button type="button" aria-label={'关闭工作区 '+label} title="释放此工作区的页面和标签" onClick={()=>close(d.key)}>关闭</button></div>
    })}</section>}
    {limitBlocked&&resident.opened.length>=residentLimit&&<small role="status" className={css.deskLimit}>已打开 3 个工作区，请先关闭一个。</small>}
    <label htmlFor="professional-filter">组件工作清单</label><input id="professional-filter" placeholder="搜索项目、需求或组件" value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className={css.professionalFilters} role="group" aria-label="按交接状态筛选"><button type="button" aria-pressed={!repairOnly} onClick={()=>setRepairOnly(false)}>全部 {frame.items.length}</button><button type="button" aria-pressed={repairOnly} onClick={()=>setRepairOnly(true)}>待修复 {repairs}</button></div>
    {selectedFiltered&&<small role="status">当前打开项不在筛选结果内。</small>}
    <div className={css.professionalListItems}>
     {items.map(item=><button className={css.professionalCard} type="button" key={professionalWorkKey(item)} data-work-item="" aria-pressed={professionalWorkKey(item)===selected} onClick={()=>select(professionalWorkKey(item))}><small>{item.projectId} · {professionalRole(item.ownerRole)}</small><strong>{item.componentId}</strong><span>{item.title}</span><span data-risk={item.state==='INVALIDATED'||undefined}>{statuses[item.state]} · {types[item.componentType]??item.componentType}</span></button>)}
     {!items.length&&<p>无匹配组件</p>}
    </div>
   </aside>}
   <div className={css.professionalDeskStack}>{resident.opened.map(d=><div key={d.grant} className={css.professionalDeskSlot} hidden={d.key!==selected}><ComponentDesk item={byKey.get(d.key)!} onFocus={()=>{if(d.key===selected)setFocused(true)}} focused={activeFocus&&d.key===selected} active={d.key===selected} onExit={()=>setFocused(false)} onRefresh={work.refresh} {...(submitReview?{submitReview}:{})} {...(stopReview?{stopReview}:{})} {...(openPlatform?{openPlatform}:{})} {...(verifyPlatform?{verifyPlatform}:{})}/></div>)}
    {!current&&<div className={css.professionalBlank}><strong>选择待处理组件</strong><p>查看该组件的交付规格、基线和交接证据。</p></div>}
   </div>
  </div>
 </section>
}
