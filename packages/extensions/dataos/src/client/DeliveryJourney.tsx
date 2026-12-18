import {useState} from 'react'
import type {AnalysisSnapshot,DeliveryComponentSummary} from '../types.ts'
import {deliveryJourney} from './delivery-journey.ts'
import css from './Workbench.module.css'
import {DeliveryEvidenceDock} from './DeliveryEvidenceDock.tsx'
import type {EvidenceKind} from './delivery-dock.ts'

const handoffLabels:Record<DeliveryComponentSummary['state'],string>={NOT_HANDED_OFF:'待交接',HANDED_OFF:'已交接',INVALIDATED:'待修复',REHANDED_OFF:'已重新交接'}
const componentLabels:Record<string,string>={DATASET:'数据集',METRIC:'指标',API:'API',PUSH_SERVICE:'推送服务',BI_DASHBOARD:'BI 看板',APPLICATION_FEATURE:'应用功能',DATA_EXPORT:'数据导出',AGENT_CAPABILITY:'Agent 能力'}
const ownerLabels:Record<string,string>={BI_OWNER:'BI 责任角色',DATA_OWNER:'数据责任角色',DATA_BP:'数据 BP'}
/** Primary-workspace carrier: an evidence-led view, never an approval/command surface. */
export function DeliveryJourney({analysis}:{analysis:AnalysisSnapshot}){
 const journey=deliveryJourney(analysis)
 const d=analysis.deliverySnapshot,h=analysis.verificationHistory
 const unavailable=['BASELINED','HANDED_OFF','FULFILLED','CLOSED'].includes(analysis.demandStatus??'')&&!d
 const alert=journey.stages.some(s=>s.tone==='warning')
 const [expanded,setExpanded]=useState(alert)
 const [desk,setDesk]=useState(false)
 const scope={projectId:analysis.projectId,demandId:analysis.demandId,revision:analysis.revision}
 const handoffEvidence=<section aria-label="组件交接状态"><header><strong>组件交接</strong>{d&&<small>基线 r{d.agreementRevision} · {d.agreementHash.slice(0,10)}…</small>}</header>
     {!d?<p role="status">基线与组件状态当前不可用。</p>:<>
      {d.components.length?<ul className={css.deliveryRows}>{d.components.map(c=><li key={c.id}><span><span>{c.id}</span>{(c.componentType||c.ownerRole)&&<small className={css.deliveryComponentMeta}>{[c.componentType&&(componentLabels[c.componentType]??c.componentType),c.ownerRole&&(ownerLabels[c.ownerRole]??c.ownerRole)].filter(Boolean).join(' · ')}</small>}</span><strong data-alert={c.state==='INVALIDATED'||undefined}>{handoffLabels[c.state]}</strong></li>)}</ul>:<p>当前基线无可显示组件。</p>}
      {d.hasMore&&<small>仅显示部分组件，无法推断完整交接结果。</small>}
     </>}
    </section>
 const verificationEvidence=<section aria-label="消费验收记录"><header><strong>消费验收记录</strong><small>历史证据，不等于当前发布许可</small></header>
     {!h?<p role="status">消费验收证据当前不可用。</p>:h.records.length?<ul className={css.deliveryRows}>{h.records.map(row=><li key={row.revision}><span>r{row.revision} <small>{d?.agreementHash===row.agreementHash?'本基线':'其他或未核对基线'}</small></span><strong data-alert={row.componentStatus!=='PASS'||row.consumptionStatus==='FAIL'||undefined}>{row.componentStatus==='PASS'?'组件通过':'组件未通过'} · {row.consumptionStatus==='PASS'?'消费通过':'消费未通过'}</strong></li>)}</ul>:<p>暂无消费验收记录。</p>}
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
   <button type="button" className={css.deliveryToggle} aria-expanded={expanded} onClick={()=>setExpanded(x=>!x)}>查看交付证据 <span aria-hidden="true">{expanded?'−':'+'}</span></button>
   {expanded&&<>
    <div className={css.evidenceMode}><button type="button" className={css.deliveryToggle} aria-pressed={desk} onClick={()=>setDesk(v=>!v)}>{desk?'返回证据摘要':'打开证据对照工作区'}</button></div>
    {desk?<DeliveryEvidenceDock key={JSON.stringify(scope)} scope={scope} renderEvidence={renderEvidence}/>:<div aria-label="交付证据" className={css.deliveryEvidence}>{handoffEvidence}{verificationEvidence}</div>}
   </>}
  </>}
 </section>
}
