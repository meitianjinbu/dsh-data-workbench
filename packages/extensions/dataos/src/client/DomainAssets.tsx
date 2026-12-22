import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {OwnedAssetFrame,OwnedAssetPublication,OwnedAssetQuery,OwnedAssetRef} from '../types.ts'
import {decodeOwnedAssetFrame} from '../owned-assets.ts'
import {observeAuthorizedWork,type AuthorizedFollower} from './authorized-work-stream.ts'
import css from './Workbench.module.css'

export type OwnedAssetFollower=AuthorizedFollower<OwnedAssetFrame>
export type SelectOwnedAssetFollower=(query:OwnedAssetQuery)=>OwnedAssetFollower
const domainQuery:OwnedAssetQuery={scope:'domains'}
const unavailable:OwnedAssetFrame={status:'unavailable'}
function assetKey(ref:OwnedAssetRef){return JSON.stringify([ref.kind,ref.domainId,ref.id,ref.version,ref.contentHash])}
type Occurrence={id:number;fingerprint:string}
type AssetProjection={frame:OwnedAssetFrame|undefined;occurrences:ReadonlyMap<string,Occurrence>;binding:{follow:OwnedAssetFollower;query:OwnedAssetQuery;refresh:number}}

/** Each authorized occurrence is scoped to its parent observation. Withdrawal and
 * regrant in a single render batch must still invalidate the descendant readers. */
function useAssetObservation(follow:OwnedAssetFollower,query:OwnedAssetQuery){
 const [refresh,setRefresh]=useState(0)
 const binding=useMemo(()=>({follow,query,refresh}),[follow,query,refresh])
 const current=useRef<AssetProjection|undefined>(undefined)
 const sequence=useRef(0)
 const [projection,setProjection]=useState<AssetProjection>()
 const clear=useCallback((frame?:OwnedAssetFrame)=>{
  const next={frame,occurrences:new Map<string,Occurrence>(),binding}
  current.current=next;setProjection(next)
 },[binding])
 useEffect(()=>{
  clear()
  const controller=new AbortController()
  observeAuthorizedWork(follow,controller.signal,()=>clear(),raw=>{
   const frame=decodeOwnedAssetFrame(raw,query)
   if(frame?.status!=='available'){clear(unavailable);return false}
   const occurrences=new Map<string,Occurrence>()
   function record(key:string,fingerprint:string){
    const old=current.current?.occurrences.get(key)
    occurrences.set(key,old?.fingerprint===fingerprint?old:{id:++sequence.current,fingerprint})
   }
   if(frame.scope==='domains')for(const domain of frame.domains)record(domain,domain)
   if(frame.scope==='inventory')for(const {ref,name,publication} of frame.items)record(assetKey(ref),JSON.stringify([name,publication]))
   const next={frame,occurrences,binding}
   current.current=next;setProjection(next)
   return true
  },()=>clear(unavailable))
  return()=>controller.abort()
 },[binding,clear,follow,query])
 const view=projection?.binding===binding?projection:undefined
 return {frame:view?.frame,occurrences:view?.occurrences,
  isCurrent:()=>!!view&&current.current===view,
  refresh:()=>{clear();if(follow.refresh)follow.refresh();else setRefresh(v=>v+1)}}
}

export function useOwnedDomains(follow:OwnedAssetFollower){return useAssetObservation(follow,domainQuery)}

function Publication({publication}:{publication:OwnedAssetPublication}){
 if(publication.status==='PUBLISHED')return <Tag tone="success">已发布</Tag>
 if(publication.status==='NOT_PUBLISHED')return <Tag tone="warning">未发布</Tag>
 return <Tag>契约文档</Tag>
}
function kindName(kind:OwnedAssetRef['kind']){return kind==='DataProduct'?'数据产品':'数据契约'}

function AssetRevision({asset,selectFollower}:{asset:OwnedAssetRef;selectFollower:SelectOwnedAssetFollower}){
 const {kind,domainId,id,version,contentHash}=asset
 const query=useMemo<OwnedAssetQuery>(()=>({scope:'revision',ref:{kind,domainId,id,version,contentHash}}),[kind,domainId,id,version,contentHash])
 const follow=useMemo(()=>selectFollower(query),[selectFollower,query])
 const observation=useAssetObservation(follow,query)
 const frame=observation.frame
 return <section aria-label="资产版本详情" className={css.assetDetail}>
  {!frame?<p role="status">正在读取资产版本…</p>:frame.status!=='available'||frame.scope!=='revision'?<><p role="status">资产版本不可用。</p><Button variant="outline" size="sm" onClick={observation.refresh}>重新读取版本</Button></>:<>
   <div className={css.assetDetailHeader}><div><small>{kindName(frame.ref.kind)} · {frame.ref.domainId}</small><h2>{frame.name}</h2></div><Publication publication={frame.publication}/></div>
   {frame.purpose&&<p className={css.assetPurpose}>{frame.purpose}</p>}
   <dl className={css.assetFacts}>
    <div><dt>版本</dt><dd>{frame.ref.version}</dd></div>
    <div><dt>标准版本</dt><dd>{frame.apiVersion}</dd></div>
    <div><dt>资产 ID</dt><dd>{frame.ref.id}</dd></div>
    <div><dt>内容摘要</dt><dd className={css.assetDigest}>{frame.ref.contentHash}</dd></div>
    {frame.publication.status==='PUBLISHED'&&<div><dt>发布证据</dt><dd className={css.assetDigest}>{frame.publication.releaseHash}</dd></div>}
   </dl>
   {frame.ref.kind==='DataProduct'&&<>
    {(['input','output'] as const).map(direction=>{
     const ports=frame.ports.filter(port=>port.direction===direction)
     return <section className={css.assetStructure} key={direction}><h3>{direction==='input'?'输入端口':'输出端口'}</h3>
      {ports.length?<ul className={css.assetPortList}>{ports.map(port=><li key={port.id}><strong>{port.name}</strong>{port.id!==port.name&&<small>{port.id}</small>}</li>)}</ul>:<p>暂无已列示端口。</p>}
     </section>
    })}
   </>}
   {frame.ref.kind==='DataContract'&&<section className={css.assetStructure}><h3>契约结构</h3>
    {frame.schemas.length?frame.schemas.map(schema=><section className={css.assetSchema} key={schema.name}>
      <h4>{schema.name}</h4>
      {schema.fields.length?<table><thead><tr><th scope="col">字段</th><th scope="col">逻辑类型</th></tr></thead><tbody>{schema.fields.map(field=><tr key={field.name}><td>{field.name}</td><td>{field.logicalType}</td></tr>)}</tbody></table>:<p>暂无已列示字段。</p>}
      {schema.hasMore&&<small>部分字段未列示。</small>}
     </section>):<p>暂无已列示契约结构。</p>}
   </section>}
   {frame.hasMore&&<p role="status">结构信息已截断，仅显示授权摘要。</p>}
  </>}
 </section>
}
function AssetInventory({domainId,selectFollower}:{domainId:string;selectFollower:SelectOwnedAssetFollower}){
 const query=useMemo<OwnedAssetQuery>(()=>({scope:'inventory',domainId}),[domainId])
 const follow=useMemo(()=>selectFollower(query),[query,selectFollower])
 const observation=useAssetObservation(follow,query)
 const [selected,setSelected]=useState<{key:string;occurrence:number}>()
 const frame=observation.frame
 const inventory=frame?.status==='available'&&frame.scope==='inventory'?frame:undefined
 const item=selected&&inventory?.items.find(item=>{
  const key=assetKey(item.ref)
  return key===selected.key&&observation.occurrences?.get(key)?.id===selected.occurrence
 })
 return <div className={css.assetLayout}>
  <section aria-label="资产版本" className={css.assetInventory}>
   <header><h2>资产版本</h2>{inventory&&<small>{inventory.items.length} 个版本{inventory.hasMore?' · 部分未列示':''}</small>}</header>
   {!frame?<p role="status">正在读取领域资产…</p>:!inventory?<><p role="status">领域资产清单不可用。</p><Button variant="outline" size="sm" onClick={observation.refresh}>重新读取清单</Button></>:!inventory.items.length?<p role="status">此领域暂无已列示的资产版本。</p>:
    <div className={css.assetRows}>{inventory.items.map(row=>{
     const key=assetKey(row.ref),occurrence=observation.occurrences?.get(key)
     return <button className={css.assetRow} key={key} type="button" aria-label={row.name+' · '+row.ref.version} aria-pressed={item===row} disabled={!occurrence} onClick={()=>{if(occurrence&&observation.isCurrent())setSelected({key,occurrence:occurrence.id})}}>
      <span className={css.assetRowName}><small>{kindName(row.ref.kind)}</small><strong>{row.name}</strong><small>{row.ref.version}</small></span><Publication publication={row.publication}/>
     </button>
    })}</div>}
  </section>
  {item&&selected?<AssetRevision key={selected.occurrence} asset={item.ref} selectFollower={selectFollower}/>:<section aria-label="资产版本详情" className={css.assetDetail}><p role="status">选择一个资产版本，查看该版本的发布状态与结构。</p></section>}
 </div>
}

/** A domain-owned metadata workspace is independent of any project or Session. */
export function DomainAssets({followDomains,selectFollower}:{followDomains:OwnedAssetFollower;selectFollower:SelectOwnedAssetFollower}){
 const observation=useOwnedDomains(followDomains)
 const [selected,setSelected]=useState<{domain:string;occurrence:number}>()
 const frame=observation.frame
 const catalog=frame?.status==='available'&&frame.scope==='domains'?frame:undefined
 const domain=selected&&observation.occurrences?.get(selected.domain)?.id===selected.occurrence?selected.domain:catalog?.domains[0]
 const occurrence=domain===undefined?undefined:observation.occurrences?.get(domain)
 return <main aria-label="DataOS 领域资产" className={css.main} data-dataos-shell="workspace">
  <header className={css.top}>长期空间 / 领域资产</header>
  <div className={css.body}>
   <div className={css.workHeader}><div><h1 className={css.heading}>领域资产</h1><small>资产元数据可见，不代表数据访问、发布或执行授权。</small></div><Button size="sm" variant="outline" onClick={observation.refresh}>刷新资产</Button></div>
   {!frame?<div className={css.panel}><p role="status">正在确认领域资产权限…</p></div>:!catalog?<div className={css.panel}><p role="status">领域资产权限不可用。</p></div>:<>
    <div className={css.assetToolbar}><label htmlFor="dataos-asset-domain">领域</label><select id="dataos-asset-domain" aria-label="领域" value={domain??''} disabled={!domain} onChange={event=>{
     const next=event.target.value,granted=observation.occurrences?.get(next)
     if(granted&&observation.isCurrent())setSelected({domain:next,occurrence:granted.id})
    }}>
     {!catalog.domains.length&&<option value="">暂无授权领域</option>}
     {catalog.domains.map(id=><option value={id} key={id}>{id}</option>)}
    </select>{catalog.hasMore&&<small>部分授权领域未列示。</small>}</div>
    {domain&&occurrence?<AssetInventory key={occurrence.id} domainId={domain} selectFollower={selectFollower}/>:<div className={css.panel}><p role="status">暂无可列示的授权领域。</p></div>}
   </>}
  </div>
 </main>
}
