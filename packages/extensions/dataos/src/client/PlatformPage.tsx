import {useId,useLayoutEffect,useState,useSyncExternalStore} from 'react'
import {Button} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {StandaloneBrowserPage} from '@deepseek-ai/dsh-client-ui-sidebar-browser/client'
import type {ProfessionalPlatformTarget} from '../types.ts'
import css from './Workbench.module.css'
export type OpenPlatformPage=(url:string)=>StandaloneBrowserPage|undefined
function PageStatus({page}:{page:StandaloneBrowserPage}){
 const frame=useSyncExternalStore(page.subscribe,page.getSnapshot,page.getSnapshot)
 return <span role="status">{frame.loading?'正在载入入口…':frame.error?'承载加载失败':'已发起平台访问'}</span>
}
export function PlatformPage({target,openPlatform}:{target:ProfessionalPlatformTarget;openPlatform?:OpenPlatformPage}){
 const viewportId=useId()
 const [page,setPage]=useState<StandaloneBrowserPage>()
 const [unavailable,setUnavailable]=useState(false)
 useLayoutEffect(()=>{
  let handle:StandaloneBrowserPage|undefined
  setPage(undefined);setUnavailable(false)
  try{
   handle=openPlatform?.(target.url)
   if(!handle){setUnavailable(true);return}
   const detach=handle.mount(viewportId)
   setPage(handle)
   return ()=>{detach();void handle?.close()}
  }catch{void handle?.close();setUnavailable(true)}
 },[openPlatform,target.url,viewportId])
 return <section className={css.platformPage} aria-label={target.label}>
  <header className={css.platformBar}><div><strong>{target.label}</strong><small>{new URL(target.url).hostname}</small></div>{page&&<><PageStatus page={page}/><Button size="sm" variant="outline" onClick={()=>page.reload()}>重新加载入口</Button></>}</header>
  {unavailable&&<div className={css.professionalBlank} role="status">当前客户端未提供允许的页面承载。</div>}
  <div id={viewportId} className={css.platformViewport}/>
  <footer className={css.platformFooter}>平台登录和操作权限独立；Web 嵌入受平台策略约束。</footer>
 </section>
}
