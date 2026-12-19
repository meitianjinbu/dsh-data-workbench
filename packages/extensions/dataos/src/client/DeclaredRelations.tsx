import { useMemo, useState } from 'react'
import { Button, Input, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { filterDeclaredFields, projectDeclaredPort, type RelationNode } from './relation-projection.ts'
import { declaredGraphSlice } from './declared-graph-slice.ts'
import { RelationCanvas } from './RelationCanvas.tsx'
import type { PortRequest } from '../types.ts'
import type { PortView } from './contract-view.ts'

const pageSize=12
const names: Record<RelationNode['kind'],string> = {product:'数据产品',port:'消费端口',contract:'数据契约',field:'字段',demand:'需求',baseline:'交付基线',component:'交付组件',dependency:'声明依赖',developmentInput:'研发输入'}
export function DeclaredRelations({port,view,canLocate,onLocate,workspace=false}: {
  port:PortRequest; view:PortView; canLocate:(pointer:string)=>boolean; onLocate:(pointer:string)=>void; workspace?:boolean
}) {
  const graph=useMemo(()=>projectDeclaredPort(port,view),[port,view])
  const [query,setQuery]=useState('')
  const [page,setPage]=useState(0)
  const matches=useMemo(()=>filterDeclaredFields(graph.nodes,query),[graph.nodes,query])
  const pages=Math.max(1,Math.ceil(matches.length/pageSize))
  const current=Math.min(page,pages-1)
  const roots=graph.nodes.filter(node=>node.kind!=='field')
  const [mode,setMode]=useState<'canvas'|'list'>('canvas')
  const visibleFields=useMemo(()=>matches.slice(current*pageSize,(current+1)*pageSize),[matches,current])
  const visibleGraph=useMemo(()=>declaredGraphSlice(graph,visibleFields.map(node=>node.id)),[graph,visibleFields])
  const fieldFilter=<div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
      <Input aria-label="关系字段搜索" placeholder="搜索关系中的字段" value={query} onChange={event=>{setQuery(event.currentTarget.value);setPage(0)}}/>
      <Tag tone="neutral">{matches.length} 个字段</Tag>
    </div>
  return <section aria-label="已发布声明关系" style={{display:'flex',flexDirection:'column',gap:10,minWidth:0,...(workspace?{flex:'1 0 auto',minHeight:'min-content'}:{})}}>
    <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}><Tag tone="info">DECLARED</Tag><span>已发布声明关系</span><Tag>{graph.nodes.length} 对象 · {graph.edges.length} 关系</Tag></div>
    <small>{workspace?'声明关系 · 非运行血缘 · 不授予访问权限':'来自已验证的发布版本，不代表运行血缘、实际影响范围或数据访问授权。'}</small>
    <div style={{display:'flex',gap:6,flexWrap:'wrap'}}><Button size="sm" variant={mode==='canvas'?'outline':'ghost'} aria-pressed={mode==='canvas'} onClick={()=>setMode('canvas')}>画布</Button><Button size="sm" variant={mode==='list'?'outline':'ghost'} aria-pressed={mode==='list'} onClick={()=>setMode('list')}>清单</Button></div>
    {mode==='list'&&<div role="group" aria-label="产品到契约关系" style={{display:'grid',justifyItems:'stretch',gap:0,maxWidth:560,margin:'0 auto',width:'100%'}}>
      {roots.map((node,i)=><div key={node.id} style={{display:'grid',justifyItems:'stretch'}}>
        {i>0 && <div style={{display:'grid',justifyItems:'center',gap:2,padding:'3px 0'}}><small>{i===1?'EXPOSES':'BINDS'}</small><span aria-hidden="true">↓</span></div>}
        <div style={{border:'1px solid var(--dsw-alias-border-default, currentColor)',borderRadius:12,padding:12,display:'grid',gap:6,overflowWrap:'anywhere'}}>
          <div><Tag tone={node.kind==='contract'?'info':'neutral'}>{names[node.kind]}</Tag></div><strong>{node.label}</strong>
        </div>
      </div>)}
      <div style={{textAlign:'center',padding:'8px 0'}}><small>DECLARES_FIELD</small><div aria-hidden="true">↓</div></div>
    </div>}
    {(!workspace||mode==='list')&&fieldFilter}
    {mode==='canvas'?<RelationCanvas graph={visibleGraph} canLocate={canLocate} onLocate={onLocate} workspace={workspace}/>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(180px,100%),1fr))',gap:8}}>
      {visibleFields.map(node=>{
        const pointer=node.pointer
        const enabled=pointer!==undefined && canLocate(pointer)
        return <div key={node.id} style={{border:'1px solid var(--dsw-alias-border-default, currentColor)',borderRadius:10,padding:10,display:'grid',gap:6,minWidth:0,overflowWrap:'anywhere'}}>
          <div><Tag tone="neutral">字段</Tag></div><strong>{node.label}</strong>
          <Button size="sm" variant="outline" disabled={!enabled} onClick={()=>{if(pointer!==undefined && canLocate(pointer))onLocate(pointer)}}>定位契约字段</Button>
        </div>
      })}
    </div>}
    {workspace&&mode==='canvas'&&fieldFilter}
    {!matches.length && <p role="status">没有匹配的已发布字段。</p>}
    {matches.length>0 && <div aria-label="关系字段分页" style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:6}}>
      <Button size="sm" disabled={current===0} onClick={()=>setPage(current-1)}>上一页</Button><span>{current+1} / {pages}</span><Button size="sm" disabled={current+1>=pages} onClick={()=>setPage(current+1)}>下一页</Button>
    </div>}
  </section>
}
