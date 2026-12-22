import {useCallback,useId,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react'
import {Button} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {StandaloneBrowserPage} from '@deepseek-ai/dsh-client-ui-sidebar-browser/client'
import type {ProfessionalPlatformTarget,ProfessionalWorkItem} from '../types.ts'
import {professionalReference} from '../professional-work.ts'
import type {VerifyPlatformLaunch} from './platform-launch.ts'
import css from './Workbench.module.css'
export type OpenPlatformPage=(url:string)=>StandaloneBrowserPage|undefined
type EntryStatus='idle'|'checking'|'denied'|'unavailable'
function PageStatus({page}:{page:StandaloneBrowserPage}){
 const frame=useSyncExternalStore(page.subscribe,page.getSnapshot,page.getSnapshot)
 return <span role="status">{frame.loading?'正在载入入口…':frame.error?'承载加载失败':'已发起平台访问'}</span>
}
export function PlatformPage({item,target,active,verifyPlatform,openPlatform}:{item:ProfessionalWorkItem;target:ProfessionalPlatformTarget;active:boolean;verifyPlatform?:VerifyPlatformLaunch;openPlatform?:OpenPlatformPage}){
 const viewportId=useId()
 const [page,setPage]=useState<StandaloneBrowserPage>()
 const [status,setStatus]=useState<EntryStatus>('idle')
 const currentHandle=useRef<{page:StandaloneBrowserPage;detach:()=>void}|undefined>(undefined)
 const operation=useRef<AbortController|undefined>(undefined)
 const scope=JSON.stringify([professionalReference(item),target])
 const current=useRef({item,target,scope,active})
 const closePage=useCallback(()=>{
  const handle=currentHandle.current
  currentHandle.current=undefined
  if(handle){
   try{handle.detach()}finally{void handle.page.close()}
  }
 },[])
 useLayoutEffect(()=>{
  const changed=current.current.scope!==scope||!active
  current.current={item,target,scope,active}
  if(changed&&operation.current){operation.current.abort();operation.current=undefined;setStatus(currentHandle.current?'idle':'denied')}
 },[scope,active,item,target])
 const request=useCallback(async()=>{
  if(operation.current)return
  if(!current.current.active){if(!currentHandle.current)setStatus('denied');return}
  const initial=current.current
  if(!verifyPlatform){setStatus('denied');return}
  if(!openPlatform){setStatus('unavailable');return}
  const controller=new AbortController()
  operation.current=controller
  setStatus('checking')
  const isCurrent=()=>operation.current===controller&&!controller.signal.aborted&&current.current.active&&current.current.scope===initial.scope
  try{
   const allowed=await verifyPlatform(initial.item,initial.target,controller.signal)
   if(!isCurrent())return
   if(!allowed){closePage();setPage(undefined);setStatus('denied');return}
   const resident=currentHandle.current
   if(resident){resident.page.reload();setStatus('idle');return}
   const handle=openPlatform(initial.target.url)
   if(!handle){setStatus('unavailable');return}
   try{
    const detach=handle.mount(viewportId)
    currentHandle.current={page:handle,detach}
    setPage(handle);setStatus('idle')
   }catch{void handle.close();setStatus('unavailable')}
  }catch{
   if(isCurrent()){closePage();setPage(undefined);setStatus('denied')}
  }finally{if(operation.current===controller)operation.current=undefined}
 },[verifyPlatform,openPlatform,viewportId,closePage])
 useLayoutEffect(()=>{
  setPage(undefined);setStatus('idle')
  void request()
  return()=>{operation.current?.abort();operation.current=undefined;closePage()}
 },[request,closePage])
 return <section className={css.platformPage} aria-label={target.label}>
  <header className={css.platformBar}><div><strong>{target.label}</strong><small>{new URL(target.url).hostname}</small></div>{page&&<><PageStatus page={page}/><Button size="sm" variant="outline" disabled={status==='checking'||!active} onClick={()=>void request()}>重新加载入口</Button></>}</header>
  {status==='checking'&&<p role="status">正在核对平台入口授权…</p>}
  {status==='denied'&&<div className={css.professionalBlank} role="status">平台入口授权已变化或不可用。<Button size="sm" variant="outline" disabled={!active} onClick={()=>void request()}>重新核对入口</Button></div>}
  {status==='unavailable'&&<div className={css.professionalBlank} role="status">当前客户端未提供允许的页面承载。</div>}
  <div id={viewportId} className={css.platformViewport}/>
  <footer className={css.platformFooter}>平台登录和操作权限独立；Web 嵌入受平台策略约束。</footer>
 </section>
}
