import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { lifecycleProjection } from './lifecycle-projection.ts'
type Projection=ReturnType<typeof lifecycleProjection>
export type LifecycleView='overview'|'design'|'relations'|'verification'|'evolution'|'consumption'
export const lifecycleViews:ReadonlyArray<{id:LifecycleView;label:string}>=[
 {id:'overview',label:'概览'},{id:'design',label:'契约设计'},{id:'relations',label:'关系与影响'},
 {id:'verification',label:'履约验证'},{id:'evolution',label:'版本演进'},{id:'consumption',label:'消费与服务'},
]
const componentLabels={NOT_HANDED_OFF:'尚未交接',HANDED_OFF:'已交接',INVALIDATED:'已失效 · 需修复',REHANDED_OFF:'已重新交接 · 需核对'} as const
export function LifecyclePanel({section,state,onDesign,onReview,onVerification}:{
 section:Exclude<LifecycleView,'design'|'relations'>;state:Projection;onDesign:()=>void;onReview:()=>void;onVerification:()=>void
}){
 const standardLabels={passed:'候选结构校验通过',failed:'候选结构校验失败',unavailable:'校验不可用',unknown:'尚无当前候选校验证据'}
 const candidateLabels={none:'尚无本地变更',editing:'正在编辑候选',saved:'已保存项目候选（未发布）'}
 if(section==='overview')return <section aria-label="契约概览" style={{display:'grid',gap:12}}>
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><Tag>发布版本 {state.publishedRef.version}</Tag><Tag>{state.declaredStatus?'声明状态 '+state.declaredStatus:'未声明状态'}</Tag></div>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(90px,1fr))',gap:8}}>
    {[[state.fieldCount,'字段'],[state.qualityCount,'质量规则'],[state.slaCount,'SLA 声明']].map(([count,label])=><div key={label} style={{padding:'8px 0',display:'grid',gap:3}}><strong style={{fontSize:22}}>{count}</strong><small>{label}</small></div>)}
   </div>
   <div style={{display:'grid',gap:6,borderTop:'1px solid var(--dsw-alias-border-default,currentColor)',paddingTop:12}}><strong>当前工作</strong><span>{candidateLabels[state.candidate]}</span><div><Button variant="primary" onClick={state.candidate==='none'?onDesign:onReview}>{state.candidate==='none'?'查看契约设计':'审阅当前候选'}</Button></div></div>
   <div style={{display:'grid',gap:6}}><strong>可信证据</strong><span>{standardLabels[state.standard]}</span><small>当前接口未提供生产履约、消费者、迁移或完整版本历史；不推断健康或影响范围。</small><div><Button variant="outline" onClick={onVerification}>查看验证证据</Button></div></div>
 </section>
 if(section==='verification')return <section aria-label="履约验证" style={{display:'grid',gap:10}}>
   <strong>验证范围与证据</strong>
   <div style={{display:'flex',justifyContent:'space-between',gap:8}}><span>ODCS 候选结构</span><Tag tone={state.standard==='passed'?'success':'neutral'}>{standardLabels[state.standard]}</Tag></div>
   {['兼容性与变更检查','业务语义一致性','实际消费回归','运行 SLA 与数据质量'].map(label=><div key={label} style={{display:'flex',justifyContent:'space-between',gap:8}}><span>{label}</span><Tag>无可用证据</Tag></div>)}
   <small>结构校验不代表业务认可、发布授权或实际履约。运行验证需要独立证据。</small>
   <section aria-label="需求级历史验收证据" style={{display:'grid',gap:8,borderTop:'1px solid var(--dsw-alias-border-l2)',paddingTop:12}}>
    <strong>需求级历史验收证据</strong><small>读取自现有 SQLite 验收记录的授权快照；不是当前端口、候选契约或运行状态的验证结论。</small>
    {state.verificationHistory===undefined?<p role="status">历史验收证据不可用。</p>:state.verificationHistory.records.length===0?<p role="status">当前需求尚无历史验收记录。</p>:<>{state.verificationHistory.records.map(item=><article key={item.revision} style={{display:'grid',gap:5,padding:'8px 0',borderBottom:'1px solid var(--dsw-alias-border-l2)'}}><strong>验证轮次 {item.revision}</strong><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><Tag>组件 {item.componentStatus}</Tag><Tag>消费 {item.consumptionStatus}</Tag></div><details><summary>历史承诺引用</summary><small style={{overflowWrap:'anywhere'}}>{item.agreementHash}</small></details></article>)}{state.verificationHistory.hasMore&&<small>仅显示最近20条。</small>}</>}
   </section>
   <section aria-label="交付承诺与组件状态" style={{display:'grid',gap:8,borderTop:'1px solid var(--dsw-alias-border-l2)',paddingTop:12}}>
    <strong>交付承诺与组件状态</strong><small>需求级读取快照；交接不等于实现完成。当前端口实际履约及复验仍需独立证据。</small>
    {state.deliverySnapshot===undefined?<p role="status">正式承诺或组件状态不可用。</p>:<>
     <div style={{display:'flex',gap:6,flexWrap:'wrap'}}><Tag>承诺 r{state.deliverySnapshot.agreementRevision}</Tag><Tag>需求 r{state.deliverySnapshot.aggregateRevision}</Tag></div>
     {state.deliverySnapshot.components.map(component=><div key={component.id} style={{display:'flex',flexWrap:'wrap',justifyContent:'space-between',gap:8,overflowWrap:'anywhere'}}><span>{component.id}</span><Tag tone={component.state==='INVALIDATED'?'warning':'neutral'}>{componentLabels[component.state]}</Tag></div>)}
     {state.deliverySnapshot.hasMore&&<small>仅显示前50项，失效组件优先。</small>}
     <details><summary>正式承诺引用</summary><small style={{overflowWrap:'anywhere'}}>{state.deliverySnapshot.agreementHash}</small></details>
     <small>如需确认最新状态，请重新读取授权对象；此处不提交交接、修复或审批。</small>
    </>}
   </section>
   <div><Button variant="outline" onClick={onReview}>进入候选审阅与 Host 校验</Button></div>
 </section>
 if(section==='evolution')return <section aria-label="版本演进" style={{display:'grid',gap:12}}>
   <strong>当前已验证发布引用</strong><span>{state.publishedRef.id} · {state.publishedRef.version}</span><small style={{overflowWrap:'anywhere'}}>SHA-256: {state.publishedRef.contentHash}</small>
   <strong>项目变更工作</strong><span>{candidateLabels[state.candidate]}</span>{state.candidateId&&<small style={{overflowWrap:'anywhere'}}>候选 ID：{state.candidateId}</small>}
   <small>候选仍基于现有版本，不是新发布版本。完整版本谱系、正式提案、发布及迁移尚无服务证据。</small>
   <div><Button variant="outline" onClick={onReview}>比较、校验与恢复项目候选</Button></div>
 </section>
 return <section aria-label="消费与服务" style={{display:'grid',gap:10}}>
   <strong>当前授权端口</strong><span>{state.port.id}</span><p>{state.port.description||'未提供端口说明'}</p><small>这是声明端口元数据，不是数据访问授权。当前未提供实际消费者、消费版本清单或迁移状态。</small><Tag>消费者证据不可用</Tag>
 </section>
}
