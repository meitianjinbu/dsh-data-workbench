import { useEffect, useRef, useState } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { candidateDiff, type Change } from './contract-view.ts'
import { intakeEditorCandidate } from './editor-intake.ts'
type Returned = {documentJson:string;changes:Change[]}
export function EmbeddedContractEditor({url,base,observed,current,onApply,onClose}:{
 url:string;base:Record<string,unknown>;observed:string;current:string;onApply:(documentJson:string)=>void;onClose:()=>void
}){
 const frame=useRef<HTMLIFrameElement|null>(null)
 const [tokens]=useState(()=>({channel:crypto.randomUUID(),snapshot:crypto.randomUUID()}))
 const opened=useRef(false)
 const invalid=useRef(false)
 const loads=useRef(0)
 const origin=new URL(url).origin
 const [status,setStatus]=useState('正在加载专业编辑器…')
 const [returned,setReturned]=useState<Returned>()
 const [confirmClose,setConfirmClose]=useState(false)
 useEffect(()=>{
  function receive(event:MessageEvent){
   const source=frame.current?.contentWindow
   if(invalid.current||!source||event.source!==source||event.origin!==origin)return
   if(event.data?.kind==='dataos-editor-ready-v1'){
    if(opened.current||observed!==current)return
    opened.current=true
    source.postMessage({kind:'dataos-editor-open-v1',...tokens,documentJson:observed},origin)
    setStatus('专业编辑器已连接；请返回候选后再审阅')
    return
   }
   if(!opened.current||event.data?.kind!=='dataos-editor-candidate-v1')return
   const result=intakeEditorCandidate({source,origin,...tokens},event,base,observed,current)
   if(result.status==='candidate'){
    setReturned({documentJson:result.documentJson,changes:candidateDiff(JSON.parse(observed),JSON.parse(result.documentJson))})
    setStatus('收到待审阅候选；尚未应用')
   }else{
    setReturned(undefined)
    setStatus(result.status==='unchanged'?'无文档变化':'候选已拒绝：'+result.reason)
   }
  }
  window.addEventListener('message',receive)
  return()=>window.removeEventListener('message',receive)
 },[origin,tokens,observed,current,base])
 function loaded(){
  loads.current+=1
  if(loads.current>1){
   invalid.current=true;setReturned(undefined);setStatus('编辑器页面已重新加载或导航，请关闭并重新打开；原草稿未被修改。');return
  }
  frame.current?.contentWindow?.postMessage({kind:'dataos-editor-hello-v1'},origin)
 }
 return <section aria-label="专业契约编辑器" style={{display:'grid',gap:10,minWidth:0}}>
  <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}><Tag tone="info">Data Contract Editor</Tag><span role="status">{status}</span><Button variant="outline" size="sm" onClick={()=>setConfirmClose(true)}>关闭专业编辑器</Button></div>
  {confirmClose&&<div role="alert"><p>关闭会放弃编辑器中尚未应用的变更；DataOS 原草稿保持不变。</p><Button onClick={onClose}>确认关闭</Button><Button onClick={()=>setConfirmClose(false)}>继续编辑</Button></div>}
  <iframe ref={frame} src={url} onLoad={loaded} title="Data Contract Editor 专业编辑工作区" sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer" style={{width:'100%',height:'min(72vh, 900px)',minHeight:360,border:'1px solid var(--dsw-alias-border-default,currentColor)'}}/>
  {returned&&<section aria-label="编辑器候选审阅" style={{display:'grid',gap:8}}>
    <strong>候选变更 · {returned.changes.length} 项</strong>
    <small>比较当前编辑快照，不授予发布权限。应用后仍需 Host 校验及项目候选保存。</small>
    <div style={{maxHeight:320,overflow:'auto'}}>{returned.changes.map(change=><div key={change.path} style={{borderBottom:'1px solid var(--dsw-alias-border-default,currentColor)',padding:'8px 0',overflowWrap:'anywhere'}}><code>{change.path}</code> <Tag>{change.kind}</Tag>{change.kind!=='add'&&<pre style={{whiteSpace:'pre-wrap'}}>原值：{JSON.stringify(change.before,null,2)}</pre>}{change.kind!=='remove'&&<pre style={{whiteSpace:'pre-wrap'}}>新值：{JSON.stringify(change.after,null,2)}</pre>}</div>)}</div>
    <div style={{display:'flex',gap:8}}><Button variant="primary" disabled={observed!==current||invalid.current} onClick={()=>{if(observed===current&&!invalid.current)onApply(returned.documentJson)}}>应用到 DataOS 草稿</Button><Button onClick={()=>setReturned(undefined)}>拒绝候选</Button></div>
  </section>}
 </section>
}
