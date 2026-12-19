/** A managed Web page occurrence is independent of Session, tabs and layout.
 * The embedding plugin owns authorization to launch a specific external entry.
 * It cannot change the address or weaken this carrier's sandbox. */
import {createIframePage} from './pages.ts'
import {parseBrowserAddress} from './browser/url.ts'
import type {BrowserFrameState} from './browser/BrowserFrame.ts'

const MANAGED_SANDBOX = 'allow-scripts allow-forms'
export interface StandaloneBrowserPage {
 readonly getSnapshot:()=>BrowserFrameState
 readonly subscribe:(listener:()=>void)=>()=>void
 mount(viewportId:string):()=>void
 /** Explicitly restart the same authorized launch entry. */
 reload():void
 close():Promise<void>
}
export interface StandaloneBrowserService {
 /** Returns no page for invalid, local or credential-bearing entry URLs. */
 open(url:string):StandaloneBrowserPage|undefined
 close():Promise<void>
}
export function createStandaloneBrowserService(applicationOrigin:()=>string):StandaloneBrowserService {
 const active=new Set<StandaloneBrowserPage>()
 let closed=false
 return {
  open(url){
   if(closed||typeof url!=='string'||url.length>2048)return
   let origin:URL,entry:URL
   try {origin=new URL(applicationOrigin());entry=new URL(url)}catch{return}
   if(!['https:','http:'].includes(origin.protocol)||entry.protocol!=='https:'||entry.username||entry.password||entry.search||entry.hash||entry.origin===origin.origin)return
   const parsed=parseBrowserAddress(entry.href,origin.origin)
   if(!parsed.ok||parsed.target.kind!=='https')return
   const target=parsed.target
   const page=createIframePage({initial:undefined,persist:()=>{},openRequested:()=>{}},MANAGED_SANDBOX)
   let disposed=false
   let disposal:Promise<void>|undefined
   const occurrence:StandaloneBrowserPage={
    getSnapshot:page.frame.getSnapshot,
    subscribe:page.frame.subscribe,
    mount(viewportId){if(disposed)return ()=>{};const detach=page.presentation.mount(viewportId);if(page.frame.getSnapshot().target===undefined)page.frame.loadUrl(target);return detach},
    reload(){if(!disposed)page.frame.loadUrl(target)},
    close(){if(disposal)return disposal;disposed=true;active.delete(occurrence);disposal=page.frame.dispose();return disposal},
   }
   active.add(occurrence)
   return occurrence
  },
  async close(){closed=true;await Promise.all([...active].map(page=>page.close()))},
 }
}
