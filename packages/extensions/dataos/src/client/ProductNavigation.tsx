import {useEffect,useState} from 'react'
import type {MainPanelId} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {PropsRuntime} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {WorkListFrame} from '../types.ts'
import {useBusinessQuestions} from './BusinessQuestionPanel.tsx'
import {observeAuthorizedWork,type BusinessQuestionFollower,type WorkFollower,type ProfessionalWorkFollower} from './authorized-work-stream.ts'
import {verifyAssignedWork} from './assigned-work.ts'
import {workbenchAudience} from './workbench-projection.ts'
import {professionalRole,useProfessionalWork} from './ProfessionalWork.tsx'
import {useOwnedDomains,type OwnedAssetFollower} from './DomainAssets.tsx'
import css from './Workbench.module.css'

export const homePanel='dataos-my-work' as MainPanelId
export const projectsPanel='dataos-projects' as MainPanelId
export const focusPanel='dataos-work-focus' as MainPanelId
export const assetsPanel='dataos-domain-assets' as MainPanelId

function useNavigationRoster(enabled:boolean,follow:WorkFollower){
 const [frame,setFrame]=useState<WorkListFrame>()
 useEffect(()=>{
  setFrame(undefined)
  if(!enabled)return
  const controller=new AbortController()
  observeAuthorizedWork(follow,controller.signal,()=>setFrame(undefined),raw=>{
   const next=verifyAssignedWork(raw)
   setFrame(next??{status:'unavailable'})
   return !!next
  },()=>setFrame({status:'unavailable'}))
  return()=>controller.abort()
 },[enabled,follow])
 return enabled?frame:undefined
}

function Mark({kind}:{kind:'home'|'project'|'ai'|'menu'}){
 return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  {kind==='home'?<><path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-7h6v7"/></>:kind==='project'?<><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M8 13h4m-4 4h8"/></>:kind==='ai'?<><path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z"/></>:<><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 4v16"/></>}
 </svg>
}
type NavActions={selectPanel:(id:MainPanelId)=>void;toggleSidebar:()=>void}
type NavProps=PropsRuntime<'sidebar'>&NavActions&{followAssignedWork:WorkFollower;followBusinessQuestions:BusinessQuestionFollower;followProfessionalWork:ProfessionalWorkFollower;followDomains:OwnedAssetFollower}
export function ProductNavigation({collapsed,drawer,usePanelInfo,selectPanel,toggleSidebar,followAssignedWork,followBusinessQuestions,followProfessionalWork,followDomains}:NavProps){
 const active=usePanelInfo(info=>info.activePanelId)
 const domains=useOwnedDomains(followDomains)
 const ownsDomains=domains.frame?.status==='available'&&domains.frame.scope==='domains'&&domains.frame.domains.length>0
 const inbox=useBusinessQuestions(followBusinessQuestions)
 const roster=useNavigationRoster(!inbox.seen&&inbox.state.status==='unavailable',followAssignedWork)
 const professional=useProfessionalWork(followProfessionalWork,!inbox.seen&&inbox.state.status==='unavailable')
 const recipientRoles=professional.frame?.status==='available'?(professional.frame.eligibleRoles??[...new Set(professional.frame.items.map(item=>item.ownerRole))]):[]
 const recipientLabel=recipientRoles.length===1?professionalRole(recipientRoles[0]!):'专业协作'
 const audience=workbenchAudience(inbox.state.status,inbox.seen,roster)
 const compact=collapsed&&!drawer
 function entry(id:MainPanelId,label:string,kind:'home'|'project',canEnter:()=>boolean=()=>true){
  return <button type="button" title={label} aria-label={label} aria-current={active===id?'page':undefined} className={css.navButton} onClick={()=>{if(canEnter())selectPanel(id)}}><Mark kind={kind}/>{!compact&&<span>{label}</span>}</button>
 }
 return <aside className={css.navigation} data-dataos-shell="navigation" data-compact={compact||undefined}>
  <div className={css.brand}><div className={css.brandMark} aria-hidden="true">D</div>{!compact&&<><span>DataOS</span><button type="button" aria-label="收起导航" title="收起导航" className={css.navToggle} onClick={toggleSidebar}><Mark kind="menu"/></button></>}{compact&&<button type="button" aria-label="展开导航" title="展开导航" className={css.navToggle} onClick={toggleSidebar}><Mark kind="menu"/></button>}</div>
  <nav aria-label="DataOS 工作台" className={css.navGroup}>
   {!compact&&<span className={css.navLabel}>个人空间</span>}
   {entry(homePanel,'我的工作','home')}
   {audience==='bp'&&<>{!compact&&<span className={css.navLabel}>项目空间</span>}{entry(projectsPanel,'项目交付','project')}</>}
   {ownsDomains&&<>{!compact&&<span className={css.navLabel}>长期空间</span>}{entry(assetsPanel,'领域资产','project',domains.isCurrent)}</>}
   {audience==='bp'&&active===focusPanel&&<div className={css.currentAI} aria-label="当前需求调查"><Mark kind="project"/>{!compact&&'当前需求调查'}</div>}
   {audience==='bp'&&active===null&&<div className={css.currentAI} aria-label="当前 AI 协作"><Mark kind="ai"/>{!compact&&'当前 AI 协作'}</div>}
  </nav>
  {!compact&&<div className={css.navFoot}><span className={css.roleDot}/>{audience==='business'?'业务协作':recipientRoles.length?recipientLabel:audience==='bp'?'数据 BP':ownsDomains?'数据负责人':audience==='checking'?'确认工作权限…':'工作权限不可用'}</div>}
 </aside>
}
export function ProductLeading({toggleSidebar}:PropsRuntime<'shell.leading'>&Pick<NavActions,'toggleSidebar'>){
 return <button type="button" aria-label="展开导航" title="展开导航" className={css.leading} onClick={toggleSidebar}><Mark kind="menu"/></button>
}
