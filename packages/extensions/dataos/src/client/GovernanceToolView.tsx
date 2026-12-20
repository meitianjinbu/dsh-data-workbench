import {useContext} from 'react'
import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {ToolCallViewProps} from '@deepseek-ai/dsh-client-ui-tool/client'
import {governanceResult,type GovernanceResult} from './governance-result.ts'
import {GovernanceEvidenceContext,matchesGovernanceWork} from './GovernanceEvidenceContext.ts'
import css from './Workbench.module.css'
/** The card is a historical receipt, not a current result or a repair action.
 * Do not reveal domain details in an unrelated/withdrawn work carrier. */
export function GovernanceResultCard({result}:{result:GovernanceResult}){
 const context=useContext(GovernanceEvidenceContext)
 if(!context||!matchesGovernanceWork(context.work,result.reference))return <span>治理回执 · 当前工作归属未确认</span>
 const {reference,verification,component}=result
 const diagnostics=verification.diagnostics
 return <section aria-label="治理证据回执" className={css.governanceRecord}>
  <header><div><Tag tone="warning">治理反例</Tag><strong style={{display:'block',marginTop:6}}>{component?.id??'消费验收 r'+reference.verificationRevision}</strong><small>基线 r{reference.agreementRevision} · 验收 r{reference.verificationRevision}</small></div><span className={css.governanceStatus} data-alert>{verification.componentStatus==='PASS'?'组件通过':'组件未通过'} · {verification.consumptionStatus==='PASS'?'消费通过':'消费未通过'}</span></header>
  {component?.repairContext&&<p style={{margin:0}}>{component.repairContext.reason}</p>}
  <div className={css.counterexampleCounts} aria-label="回执反例计数"><span>缺失行 {diagnostics.missingRows}</span><span>额外行 {diagnostics.unexpectedRows}</span><span>字段差异 {diagnostics.valueMismatches}</span></div>
  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><small>当次只读回执 · 未授权修复</small><Button size="sm" variant="outline" onClick={()=>context.locate(reference)}>定位当前治理证据</Button></div>
 </section>
}
export function GovernanceToolView({phase,block,inspect}:ToolCallViewProps){
 const settled=phase==='result'
 const only=settled&&block.content.length===1?block.content[0]:undefined
 const stopped=settled&&typeof block.meta==='object'&&block.meta!==null&&'stopped' in block.meta&&block.meta.stopped===true
 const result=settled&&!block.isError&&!stopped&&block.call?.name==='governance_reference_read'&&only?.type==='text'?governanceResult(block.call.argsRaw,only.text):undefined
 return <div style={{display:'grid',gap:6}}>
  {result?<GovernanceResultCard result={result}/>:<span>{settled?'治理证据回执不可用，请检查调用轨迹。':'正在核对治理证据版本…'}</span>}
  {inspect&&<Button size="sm" variant="ghost" onClick={inspect}>查看调用轨迹</Button>}
 </div>
}
