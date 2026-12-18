import { useState } from 'react'
import { Button, Input, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { platformUrl } from './platform-navigation.ts'
export function NativeWorkspaceTools({openRelations,openBrowser,presentation}:{
  openRelations:(placement:'adjacent'|'float')=>boolean; openBrowser:(url:string)=>boolean;presentation?:{fullscreen:boolean;toggle:()=>boolean}
}) {
  const [expanded,setExpanded]=useState(false)
  const [platform,setPlatform]=useState<'DataWorks'|'Flink'>('DataWorks')
  const [address,setAddress]=useState('')
  const [error,setError]=useState('')
  function launch(){
    const url=platformUrl(address,window.location.origin)
    if(!url){setError('请输入合法的 HTTPS 平台地址（不得包含账号密码或指向当前应用）。');return}
    if(!openBrowser(url)){setError('当前会话的原生浏览器不可用。请确认已加载 Browser 插件。');return}
    setError('')
    setAddress('')
  }
  return <div style={{display:'grid',gap:8,marginBottom:12}}>
    <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>
      {presentation&&<Button variant="primary" size="sm" onClick={()=>{setError(presentation.toggle()?'':'无法切换工作区，请重新打开当前工具。')}}>{presentation.fullscreen?'返回 AI 协作':'沉浸工作区'}</Button>}
      <Button variant="outline" size="sm" onClick={()=>{setError(openRelations('adjacent')?'':'无法打开关系工作区，请重新打开契约。')}}>并排查看关系</Button>
      <Button variant="outline" size="sm" onClick={()=>{setError(openRelations('float')?'':'无法打开关系工作区，请重新打开契约。')}}>浮动查看关系</Button>
      <Button variant="outline" size="sm" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>打开专业平台</Button>
    </div>
    {expanded&&<div style={{border:'1px solid var(--dsw-alias-border-default, currentColor)',padding:12,borderRadius:10,display:'grid',gap:8}}>
      <div><Tag tone="info">原生 Browser · 多 Tab</Tag></div>
      <div role="group" aria-label="专业平台选择" style={{display:'flex',gap:6}}>
        {(['DataWorks','Flink'] as const).map(name=><Button key={name} size="sm" variant={name===platform?'outline':'ghost'} aria-pressed={name===platform} onClick={()=>{setPlatform(name);setAddress('');setError('')}}>{name}</Button>)}
      </div>
      <label>{platform} 控制台地址<Input value={address} placeholder="https://…" onChange={event=>{setAddress(event.currentTarget.value);setError('')}}/></label>
      <small>由你提供企业控制台地址；不会附加契约内容或凭据，也不会执行平台操作。是否可嵌入取决于平台与 DSH 浏览器环境。</small>
      <div><Button variant="primary" disabled={!address.trim()} onClick={launch}>在原生浏览器中打开</Button></div>
    </div>}
    {error&&<p role="alert">{error}</p>}
  </div>
}
