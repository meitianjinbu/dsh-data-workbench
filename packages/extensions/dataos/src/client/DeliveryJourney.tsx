import {useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import type {AnalysisSnapshot,DeliveryComponentSummary,DemandVerificationSummary,VerificationDiagnostics} from '../types.ts'
import {deliveryJourney} from './delivery-journey.ts'
import css from './Workbench.module.css'
import {DeliveryEvidenceDock} from './DeliveryEvidenceDock.tsx'
import {governanceEvidence,type GovernanceTarget} from '../governance-reference.ts'
import type {EvidenceKind} from './delivery-dock.ts'

const handoffLabels:Record<DeliveryComponentSummary['state'],string>={NOT_HANDED_OFF:'待交接',HANDED_OFF:'已交接',INVALIDATED:'待修复',REHANDED_OFF:'已重新交接'}
const componentLabels:Record<string,string>={DATASET:'数据集',METRIC:'指标',API:'API',PUSH_SERVICE:'推送服务',BI_DASHBOARD:'BI 看板',APPLICATION_FEATURE:'应用功能',DATA_EXPORT:'数据导出',AGENT_CAPABILITY:'Agent 能力'}
const ownerLabels:Record<string,string>={BI_OWNER:'BI 责任角色',DATA_OWNER:'数据责任角色',DATA_BP:'数据 BP',DATA_DEVELOPER:'数据开发',DATA_OPS:'数据运维'}
type RecordTarget={kind:EvidenceKind;id:string;sequence:number;componentId?:string}
type Target=(RecordTarget|{kind:EvidenceKind;id?:never;sequence:number;componentId?:never})&{scope:string}
const unique=<T,>(values:readonly T[],predicate:(value:T)=>boolean):T|undefined=>{
 const matches=values.filter(predicate)
 return matches.length===1?matches[0]:undefined
}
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
/** Stage navigation focuses the evidence group rather than implying a selected record. */
function EvidenceSection({name,selected,children}:{name:string;selected:number|undefined;children:ReactNode}){
 const element=useRef<HTMLElement>(null)
 useLayoutEffect(()=>{
  if(selected===undefined)return
  element.current?.focus({preventScroll:true})
  element.current?.scrollIntoView?.({block:'nearest',inline:'nearest'})
 },[selected])
 return <section aria-label={name} ref={element} tabIndex={-1} className={css.evidenceGroup}>{children}</section>
}
/** A focused check opens its own collapsed group, including after a DockKit
 * tab is opened. A check remains a recorded observation, never a handoff grant. */
function ComponentChecks({revision,details,focus,canLocate,onLocate}:{revision:number;details:VerificationDiagnostics;focus?:{componentId:string;sequence:number};canLocate:(id:string)=>boolean;onLocate:(id:string)=>void}){
 const group=useRef<HTMLDetailsElement>(null)
 const target=useRef<HTMLLIElement>(null)
 useLayoutEffect(()=>{
  if(!focus||!group.current||!target.current)return
  group.current.open=true
  target.current.focus({preventScroll:true})
  target.current.scrollIntoView?.({block:'nearest',inline:'nearest'})
 },[focus?.componentId,focus?.sequence])
 return <details ref={group} className={css.componentChecks}>
  <summary>组件检查结果{details.hasMoreComponents?'（摘要）':''}</summary>
  <ul>{details.componentResults.map(result=>{
   const selected=focus?.componentId===result.componentId
   return <li key={result.componentId} ref={selected?target:undefined} tabIndex={-1} aria-label={'验收轮次 r'+revision+' · 组件 '+result.componentId} data-selected={selected||undefined}>
    <span>组件 {result.componentId}</span><span data-alert={result.status==='FAIL'||undefined}>{result.status==='PASS'?'通过':'未通过'}</span>
    {canLocate(result.componentId)&&<button type="button" className={css.governanceLink} aria-label={'定位组件 '+result.componentId+' 的交接记录'} onClick={()=>onLocate(result.componentId)}>定位交接</button>}
   </li>
  })}</ul>
  {details.hasMoreComponents&&<small>仅展示部分组件检查结果。</small>}
 </details>
}
/** Primary-workspace carrier: an evidence-led view, never an approval/command surface. */
export function DeliveryJourney({analysis,onQuote,quoting=false,initialFocus}:{analysis:AnalysisSnapshot;onQuote?:(target:GovernanceTarget)=>void;quoting?:boolean;initialFocus?:RecordTarget}){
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
 const locate=(kind:EvidenceKind,id?:string,componentId?:string)=>{
  setExpanded(true)
  setTarget(previous=>{
   const base={kind,scope:scopeKey,sequence:(previous?.sequence??0)+1}
   return id===undefined?base:{...base,id,...(componentId?{componentId}:{})}
  })
 }
 const groupFocus=(kind:EvidenceKind)=>selected?.kind===kind&&selected.id===undefined?selected.sequence:undefined
 const highlight=(kind:EvidenceKind,id:string)=>selected?.kind===kind&&selected.id===id&&!selected.componentId?selected.sequence:undefined
 // Cross-record navigation requires the exact current demand and baseline.
 // Missing rows in either bounded summary are not evidence of a check.
 const bound=!!(d&&h&&analysis.authorized===false&&d.authorized===false&&h.authorized===false&&d.demandId===analysis.demandId&&h.demandId===analysis.demandId&&d.aggregateRevision===analysis.revision)
 const currentRecord=(revision:number)=>{
  const row=bound&&h?unique(h.records,r=>r.revision===revision):undefined
  return row?.agreementHash===d?.agreementHash?row:undefined
 }
 const currentComponent=(id:string)=>{
  const component=bound&&d?unique(d.components,c=>c.id===id):undefined
  return component&&component.state!=='NOT_HANDED_OFF'?component:undefined
 }
 const currentCheck=(row:DemandVerificationSummary,id:string)=>currentRecord(row.revision)===row&&currentComponent(id)?unique(row.diagnostics?.componentResults??[],result=>result.componentId===id):undefined
 const latestCheck=(id:string)=>{
  if(!h||!currentComponent(id))return
  let latest:{revision:number;status:'PASS'|'FAIL'}|undefined
  for(const row of h.records){
   const check=currentCheck(row,id)
   if(check&&(!latest||row.revision>latest.revision))latest={revision:row.revision,status:check.status}
  }
  return latest
 }

 const quoteAction=(target:GovernanceTarget,label:string)=>analysis.sessionId&&onQuote&&governanceEvidence(analysis,target)?<button type="button" className={css.governanceQuote} aria-label={label} disabled={quoting} onClick={()=>onQuote(target)}>引用到 AI</button>:null
 const handoffEvidence=<EvidenceSection name="组件交接状态" selected={groupFocus('handoff')}><header><strong>组件交接</strong>{d&&<small>基线 r{d.agreementRevision} · {d.agreementHash.slice(0,10)}…</small>}</header>
     {!d?<p role="status">基线与组件状态当前不可用。</p>:<>
      {d.components.length?<ul className={css.governanceRecords}>{d.components.map(c=>{
       const repair=c.repairContext,check=latestCheck(c.id)
       return <li key={c.id}><EvidenceRecord name={'组件 '+c.id} selected={highlight('handoff',c.id)}>
        <header><div><strong>{c.id}</strong>{(c.componentType||c.ownerRole)&&<small className={css.deliveryComponentMeta}>{[c.componentType&&(componentLabels[c.componentType]??c.componentType),c.ownerRole&&(ownerLabels[c.ownerRole]??c.ownerRole)].filter(Boolean).join(' · ')}</small>}</div><span className={css.governanceStatus} data-alert={c.state==='INVALIDATED'||undefined}>{handoffLabels[c.state]}</span></header>
        {!repair&&c.state==='INVALIDATED'&&<small>修复依据当前不可用。</small>}
        {repair&&<div className={css.repairContext}><p>{repair.reason}</p><small>{c.state==='REHANDED_OFF'?'历史失效依据':'当前交接失效依据'}</small>{currentRecord(repair.verificationRevision)?<button type="button" className={css.governanceLink} onClick={()=>locate('verification',String(repair.verificationRevision))}>定位验收轮次 r{repair.verificationRevision}</button>:<small>关联验收不在当前证据摘要</small>}</div>}
        {check&&<button type="button" className={css.governanceLink} aria-label={'定位组件 '+c.id+' 最近可见验收检查 r'+check.revision+' · '+(check.status==='PASS'?'通过':'未通过')} onClick={()=>locate('verification',String(check.revision),c.id)}>历史验收检查 r{check.revision} · {check.status==='PASS'?'通过':'未通过'} ↗</button>}
        {repair&&quoteAction({kind:'repair',verificationRevision:repair.verificationRevision,componentId:c.id},'引用修复对象 '+c.id+' 到 AI')}
       </EvidenceRecord></li>
      })}</ul>:<p>当前基线无可显示组件。</p>}
      {d.hasMore&&<small>仅显示部分组件，无法推断完整交接结果。</small>}
     </>}
    </EvidenceSection>
 const verificationEvidence=<EvidenceSection name="消费验收记录" selected={groupFocus('verification')}><header><strong>消费验收记录</strong><small>历史证据，不等于当前发布许可</small></header>
     {!h?<p role="status">消费验收证据当前不可用。</p>:h.records.length?<ul className={css.governanceRecords}>{h.records.map(row=>{
      const sameBaseline=d?.agreementHash===row.agreementHash
      const affected=currentRecord(row.revision)===row?d?.components.filter(c=>c.repairContext?.verificationRevision===row.revision)??[]:[]
      const details=row.diagnostics
      const checkFocus=selected?.kind==='verification'&&selected.id===String(row.revision)&&selected.componentId&&currentCheck(row,selected.componentId)?{componentId:selected.componentId,sequence:selected.sequence}:undefined
      return <li key={row.revision}><EvidenceRecord name={'验收轮次 r'+row.revision} selected={highlight('verification',String(row.revision))}>
       <header><div><strong>r{row.revision}</strong> <small>{sameBaseline?'本基线':'其他或未核对基线'}</small></div><span className={css.governanceStatus} data-alert={row.componentStatus!=='PASS'||row.consumptionStatus==='FAIL'||undefined}>{row.componentStatus==='PASS'?'组件通过':'组件未通过'} · {row.consumptionStatus==='PASS'?'消费通过':'消费未通过'}</span></header>
       {details?<><div className={css.counterexampleCounts} aria-label="消费反例计数"><span>缺失行 {details.missingRows}</span><span>额外行 {details.unexpectedRows}</span><span>字段差异 {details.valueMismatches}</span></div>
        <ComponentChecks revision={row.revision} details={details} {...(checkFocus?{focus:checkFocus}:{})} canLocate={id=>!!currentCheck(row,id)} onLocate={id=>locate('handoff',id)}/></>:<small>反例明细当前不可用。</small>}
       {affected.length>0&&<div className={css.repairContext}><small>关联修复记录 · 已存证影响</small>{affected.map(c=><button key={c.id} type="button" className={css.governanceLink} onClick={()=>locate('handoff',c.id)}>{'定位受影响组件 '+c.id}</button>)}</div>}
       {quoteAction({kind:'verification',verificationRevision:row.revision},'引用验收反例 r'+row.revision+' 到 AI')}
       {d?.hasMore&&sameBaseline&&<small>仅显示部分交接组件，影响范围可能不完整。</small>}
      </EvidenceRecord></li>
     })}</ul>:<p>暂无消费验收记录。</p>}
     {h?.hasMore&&<small>仅显示最近 20 次记录。</small>}
    </EvidenceSection>
 const renderEvidence=(kind:EvidenceKind)=>kind==='handoff'?handoffEvidence:verificationEvidence
 return <section aria-label="需求交付链路" className={css.deliveryJourney}>
  <ol className={css.deliveryStages}>
   {journey.stages.map(stage=>{
    let evidence:EvidenceKind|undefined
    if(stage.id==='handoff'&&analysis.authorized===false&&d?.authorized===false&&d.demandId===analysis.demandId&&d.aggregateRevision===analysis.revision)evidence='handoff'
    if(stage.id==='verification'&&analysis.authorized===false&&h?.authorized===false&&h.demandId===analysis.demandId)evidence='verification'
    const evidenceKind=evidence
    const contents=<><span className={css.stageLabel}><span className={css.stageDot} aria-hidden="true"/>{stage.label}{evidence&&<span className={css.stageArrow} aria-hidden="true">↗</span>}</span><strong>{stage.value}</strong></>
    return <li key={stage.id} data-tone={stage.tone} data-actionable={!!evidence||undefined} className={css.deliveryStage}>
     {evidenceKind?<button type="button" className={css.stageButton} aria-label={stage.label+'：'+stage.value+'，查看证据'} onClick={()=>locate(evidenceKind)}>{contents}</button>:contents}
    </li>
   })}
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
