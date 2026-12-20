import {useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import type {AnalysisSnapshot,DeliveryComponentSummary} from '../types.ts'
import {deliveryJourney} from './delivery-journey.ts'
import css from './Workbench.module.css'
import {DeliveryEvidenceDock} from './DeliveryEvidenceDock.tsx'
import {governanceEvidence,type GovernanceTarget} from '../governance-reference.ts'
import type {EvidenceKind} from './delivery-dock.ts'

const handoffLabels:Record<DeliveryComponentSummary['state'],string>={NOT_HANDED_OFF:'待交接',HANDED_OFF:'已交接',INVALIDATED:'待修复',REHANDED_OFF:'已重新交接'}
const componentLabels:Record<string,string>={DATASET:'数据集',METRIC:'指标',API:'API',PUSH_SERVICE:'推送服务',BI_DASHBOARD:'BI 看板',APPLICATION_FEATURE:'应用功能',DATA_EXPORT:'数据导出',AGENT_CAPABILITY:'Agent 能力'}
const ownerLabels:Record<string,string>={BI_OWNER:'BI 责任角色',DATA_OWNER:'数据责任角色',DATA_BP:'数据 BP',DATA_DEVELOPER:'数据开发',DATA_OPS:'数据运维'}
type Target={kind:EvidenceKind;id:string;scope:string;sequence:number}
/** Focus is an explicit user intent for an exact record, not a mutation or a grant. */
function EvidenceRecord({name,selected,children}:{name:string;selected:number|undefined;children:ReactNode}){
 const element=useRef<HTMLElement>(null)
 useLayoutEffect(()=>{
  if(selected===undefined)return
  element.current?.focus({preventScroll:true})
  element.current?.scrollIntoView?.({block:'nearest',inline:'nearest'})
 },[selected])
 return <article aria-label={name} ref={element} tabIndex={-1} data-selected={selected!==undefined||undefined} className={css.governanceRecord}>{children}</article>
}
/** Primary-workspace carrier: an evidence-led view, never an approval/command surface. */
export function DeliveryJourney({analysis,onQuote,quoting=false,initialFocus}:{analysis:AnalysisSnapshot;onQuote?:(target:GovernanceTarget)=>void;quoting?:boolean;initialFocus?:Omit<Target,'scope'>}){
 const journey=deliveryJourney(analysis)
 const d=analysis.deliverySnapshot,h=analysis.verificationHistory
 const unavailable=['BASELINED','HANDED_OFF','FULFILLED','CLOSED'].includes(analysis.demandStatus??'')&&!d
 const alert=journey.stages.some(s=>s.tone==='warning')
 const [expanded,setExpanded]=useState(alert||!!initialFocus)
 const [desk,setDesk]=useState(false)
 const scope={projectId:analysis.projectId,demandId:analysis.demandId,revision:analysis.revision}
 const scopeKey=JSON.stringify(scope)
 const [target,setTarget]=useState<Target|undefined>(()=>initialFocus?{...initialFocus,scope:scopeKey}:undefined)
 const selected=target?.scope===scopeKey?target:undefined
 const locate=(kind:EvidenceKind,id:string)=>setTarget(previous=>({kind,id,scope:scopeKey,sequence:(previous?.sequence??0)+1}))
 const highlight=(kind:EvidenceKind,id:string)=>selected?.kind===kind&&selected.id===id?selected.sequence:undefined
 const currentRecord=(revision:number)=>h?.records.find(row=>row.revision===revision&&row.agreementHash===d?.agreementHash)

 const quoteAction=(target:GovernanceTarget,label:string)=>analysis.sessionId&&onQuote&&governanceEvidence(analysis,target)?<button type="button" className={css.governanceQuote} aria-label={label} disabled={quoting} onClick={()=>onQuote(target)}>引用到 AI</button>:null
 const handoffEvidence=<section aria-label="组件交接状态"><header><strong>组件交接</strong>{d&&<small>基线 r{d.agreementRevision} · {d.agreementHash.slice(0,10)}…</small>}</header>
     {!d?<p role="status">基线与组件状态当前不可用。</p>:<>
      {d.components.length?<ul className={css.governanceRecords}>{d.components.map(c=>{
       const repair=c.repairContext
       return <li key={c.id}><EvidenceRecord name={'组件 '+c.id} selected={highlight('handoff',c.id)}>
        <header><div><strong>{c.id}</strong>{(c.componentType||c.ownerRole)&&<small className={css.deliveryComponentMeta}>{[c.componentType&&(componentLabels[c.componentType]??c.componentType),c.ownerRole&&(ownerLabels[c.ownerRole]??c.ownerRole)].filter(Boolean).join(' · ')}</small>}</div><span className={css.governanceStatus} data-alert={c.state==='INVALIDATED'||undefined}>{handoffLabels[c.state]}</span></header>
        {!repair&&c.state==='INVALIDATED'&&<small>修复依据当前不可用。</small>}
        {repair&&<div className={css.repairContext}><p>{repair.reason}</p><small>{c.state==='REHANDED_OFF'?'历史失效依据':'当前交接失效依据'}</small>{currentRecord(repair.verificationRevision)?<button type="button" className={css.governanceLink} onClick={()=>locate('verification',String(repair.verificationRevision))}>定位验收轮次 r{repair.verificationRevision}</button>:<small>关联验收不在当前证据摘要</small>}</div>}
        {repair&&quoteAction({kind:'repair',verificationRevision:repair.verificationRevision,componentId:c.id},'引用修复对象 '+c.id+' 到 AI')}
       </EvidenceRecord></li>
      })}</ul>:<p>当前基线无可显示组件。</p>}
      {d.hasMore&&<small>仅显示部分组件，无法推断完整交接结果。</small>}
     </>}
    </section>
 const verificationEvidence=<section aria-label="消费验收记录"><header><strong>消费验收记录</strong><small>历史证据，不等于当前发布许可</small></header>
     {!h?<p role="status">消费验收证据当前不可用。</p>:h.records.length?<ul className={css.governanceRecords}>{h.records.map(row=>{
      const sameBaseline=d?.agreementHash===row.agreementHash
      const affected=sameBaseline?d?.components.filter(c=>c.repairContext?.verificationRevision===row.revision)??[]:[]
      const details=row.diagnostics
      return <li key={row.revision}><EvidenceRecord name={'验收轮次 r'+row.revision} selected={highlight('verification',String(row.revision))}>
       <header><div><strong>r{row.revision}</strong> <small>{sameBaseline?'本基线':'其他或未核对基线'}</small></div><span className={css.governanceStatus} data-alert={row.componentStatus!=='PASS'||row.consumptionStatus==='FAIL'||undefined}>{row.componentStatus==='PASS'?'组件通过':'组件未通过'} · {row.consumptionStatus==='PASS'?'消费通过':'消费未通过'}</span></header>
       {details?<><div className={css.counterexampleCounts} aria-label="消费反例计数"><span>缺失行 {details.missingRows}</span><span>额外行 {details.unexpectedRows}</span><span>字段差异 {details.valueMismatches}</span></div>
        <details className={css.componentChecks}><summary>组件检查结果{details.hasMoreComponents?'（摘要）':''}</summary><ul>{details.componentResults.map(result=><li key={result.componentId}><span>组件 {result.componentId}</span><span data-alert={result.status==='FAIL'||undefined}>{result.status==='PASS'?'通过':'未通过'}</span></li>)}</ul>{details.hasMoreComponents&&<small>仅展示部分组件检查结果。</small>}</details></>:<small>反例明细当前不可用。</small>}
       {affected.length>0&&<div className={css.repairContext}><small>关联修复记录 · 已存证影响</small>{affected.map(c=><button key={c.id} type="button" className={css.governanceLink} onClick={()=>locate('handoff',c.id)}>{'定位受影响组件 '+c.id}</button>)}</div>}
       {quoteAction({kind:'verification',verificationRevision:row.revision},'引用验收反例 r'+row.revision+' 到 AI')}
       {d?.hasMore&&sameBaseline&&<small>仅显示部分交接组件，影响范围可能不完整。</small>}
      </EvidenceRecord></li>
     })}</ul>:<p>暂无消费验收记录。</p>}
     {h?.hasMore&&<small>仅显示最近 20 次记录。</small>}
    </section>
 const renderEvidence=(kind:EvidenceKind)=>kind==='handoff'?handoffEvidence:verificationEvidence
 return <section aria-label="需求交付链路" className={css.deliveryJourney}>
  <ol className={css.deliveryStages}>
   {journey.stages.map(stage=><li key={stage.id} data-tone={stage.tone} className={css.deliveryStage}>
    <span className={css.stageLabel}><span className={css.stageDot} aria-hidden="true"/>{stage.label}</span>
    <strong>{stage.value}</strong>
   </li>)}
  </ol>
  {(d||h||unavailable)&&<>
   <div className={css.deliveryControls}><button type="button" className={css.deliveryToggle} aria-expanded={expanded} onClick={()=>{setTarget(undefined);setExpanded(x=>!x)}}>查看交付证据 <span aria-hidden="true">{expanded?'−':'+'}</span></button>
   {expanded&&<button type="button" className={css.deliveryToggle} aria-pressed={desk} onClick={()=>{setTarget(undefined);setDesk(v=>!v)}}>{desk?'返回证据摘要':'打开证据对照工作区'}</button>}</div>
   {expanded&&<>
    {desk?<DeliveryEvidenceDock key={JSON.stringify(scope)} scope={scope} renderEvidence={renderEvidence} {...(selected?{navigation:{kind:selected.kind,sequence:selected.sequence}}:{})}/>:<div aria-label="交付证据" className={css.deliveryEvidence}>{handoffEvidence}{verificationEvidence}</div>}
   </>}
  </>}
 </section>
}
