import {Button,Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {ProfessionalWorkItem} from '../types.ts'
import {projectOperationsReadiness} from './professional-context.ts'
import css from './Workbench.module.css'
const roleLabels:Record<string,string>={DATA_OPS:'数据运维',DATA_DEVELOPER:'数据开发',DATA_BP:'数据 BP',BI_OWNER:'BI 负责人',DATA_OWNER:'数据负责人',BUSINESS:'业务'}
const phaseLabels:Record<string,string>={BASELINE:'基线前',HANDOFF:'交接前',ACCEPTANCE:'验收前',OPERATE:'运行前'}
/** An operations recipient's contract view. No telemetry, independent test
 * result, incident, operational authority or recovery is inferred from handoff. */
export function OperationsReadiness({item,onLocateObligation}:{item:ProfessionalWorkItem;onLocateObligation:(id:string)=>void}){
 const readiness=projectOperationsReadiness(item)
 if(!readiness)return null
 const invalid=readiness.handoffState==='INVALIDATED'
 return <section className={css.opsReadiness} aria-label="运行前核查">
  <header><div><strong>运行前核查</strong><small>{readiness.status==='input-unavailable'?'无可核对的正式输入':`组件 r${readiness.componentRevision} · 运维输入 r${readiness.inputRevision}`}</small></div><Tag tone="warning">{invalid?'原交接已失效':'待核验'}</Tag></header>
  {invalid&&<p role="status" className={css.professionalAlert}>原交接已失效；仅供排查。不得将旧规格视为当前运行放行依据。</p>}
  <section className={css.opsSummary} aria-label="核查状态">
   <div><small>运行前义务</small><strong>{readiness.status==='input-unavailable'?'未知':readiness.required.length}</strong></div>
   <div><small>关键义务</small><strong>{readiness.status==='input-unavailable'?'未知':readiness.required.filter(o=>o.critical).length}</strong></div>
   <div><small>运行观测</small><strong>未接入运行观测</strong></div>
  </section>
  {readiness.status==='input-unavailable'?<p role="status">当前交接缺少可核对的正式输入；不能判断运行前要求。</p>:<>
   <section className={css.opsSection}>
    <h3>运行前验证义务</h3>
    {readiness.status==='no-declared-operate-obligation'?<p role="status">未声明运行前义务；不代表已满足运行条件。</p>:<div className={css.opsObligations}>{readiness.required.map(o=><article key={o.id} className={css.opsObligation}>
     <header><strong>{o.assertion}</strong><div className={css.opsObligationActions}><Tag tone={o.critical?'warning':'neutral'}>{o.critical?'关键':'一般'} · 待核验</Tag><Button size="sm" variant="outline" aria-label={'定位义务：'+o.assertion} onClick={()=>onLocateObligation(o.id)}>定位契约</Button></div></header>
     <dl className={css.professionalFields}>
      <div><dt>检查对象</dt><dd>{o.subjectRef.kind} / {o.subjectRef.id} · r{o.subjectRef.revision}</dd></div>
      <div><dt>方法引用</dt><dd>{o.methodRef}</dd></div>
      <div><dt>责任角色</dt><dd>{roleLabels[o.ownerRole]??o.ownerRole}</dd></div>
      <div><dt>期望结果</dt><dd><code>{JSON.stringify(o.expected)}</code></dd></div>
     </dl>
    </article>)}</div>}
   </section>
   <section className={css.opsSection}><h3>前置交付义务</h3>
    {readiness.prerequisites.length===0?<p>未声明前置义务。</p>:<div className={css.inputTableWrap}><table className={css.inputTable}><thead><tr><th>约束</th><th>阶段</th><th>责任角色</th><th>结果</th></tr></thead><tbody>{readiness.prerequisites.map(o=><tr key={o.id}><td><button type="button" className={css.obligationLink} aria-label={'定位义务：'+o.assertion} onClick={()=>onLocateObligation(o.id)}>{o.assertion}</button></td><td>{phaseLabels[o.requiredBefore]}</td><td>{roleLabels[o.ownerRole]??o.ownerRole}</td><td>未核对</td></tr>)}</tbody></table></div>}
   </section>
   <section className={css.opsSection}><h3>交接上下文</h3><dl className={css.professionalFields}><div><dt>声明依赖</dt><dd>{readiness.dependencyIds.join('、')||'无声明'}</dd></div><div><dt>延期问题</dt><dd>{readiness.deferredIssueIds.join('、')||'无声明'}</dd></div><div><dt>证据引用</dt><dd>{readiness.evidenceRefs.map(r=>r.kind+' / '+r.id+' · r'+r.revision).join('；')||'无声明'}</dd></div></dl></section>
  </>}
  <p className={css.opsBoundary}>契约声明不是独立验收或实时告警。平台访问不构成处置授权；执行、审批和恢复观测在独立证据链中确认。</p>
 </section>
}
