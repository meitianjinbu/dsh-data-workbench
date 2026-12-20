import {useLayoutEffect,useRef} from 'react'
import {Tag,JsonTree} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {ProfessionalWorkItem} from '../types.ts'
import {professionalInputTitle} from '../professional-work.ts'
import {decodeBoundDevelopmentInput} from './professional-context.ts'
import css from './Workbench.module.css'
const refText=(ref:{kind:string;id:string;revision:number})=>ref.kind+' / '+ref.id+' · r'+ref.revision
const phases:Record<string,string>={BASELINE:'基线前',HANDOFF:'交接前',ACCEPTANCE:'验收前',OPERATE:'运行前'}
const assessments:Record<string,string>={SUITABLE:'适用',CONDITIONAL:'有条件适用',UNSUITABLE:'不适用',UNKNOWN:'待确认'}
const treeLabels={copyValue:'复制值',copyJson:'复制 JSON',copyPath:'复制路径',copyPrettyJson:'复制格式化 JSON',copyCompactJson:'复制紧凑 JSON',copied:'已复制',copyFailed:'复制失败',collapseNode:'折叠',expandNode:'展开',copyButtonTitle:(action:string)=>action}
export type ObligationFocus={id:string;inputId:string;inputRevision:number;subjectHash:string;sequence:number}
export function DevelopmentInput({item,focus}:{item:ProfessionalWorkItem;focus?:ObligationFocus}){
 const target=useRef<HTMLDetailsElement>(null)
 const input=decodeBoundDevelopmentInput(item)
 const title=professionalInputTitle(item.ownerRole)
 // Locate only a unique obligation in the exact current, decoded handoff.
 // This is local presentation, never approval or successful verification.
 const located=focus&&input&&focus.subjectHash===item.subjectHash&&focus.inputId===input.id&&focus.inputRevision===input.revision&&input.obligations.filter(o=>o.id===focus.id).length===1?focus.id:undefined
 useLayoutEffect(()=>{
  const details=target.current
  if(!located||!details)return
  details.open=true
  const summary=details.querySelector('summary')
  summary?.focus({preventScroll:true})
  details.scrollIntoView?.({block:'nearest',inline:'nearest'})
 },[focus,located])
 if(!input)return <section aria-label={'正式'+title}><p role="status">正式输入不存在或无法核对当前交接，不展示未经核对的内容。</p></section>
 return <section className={css.developmentInput} aria-label={'正式'+title}>
  <header><div><strong>{title} · r{input.revision}</strong><small>组件版本 r{input.componentRevision} · 绑定当前交接</small></div><Tag tone="neutral">只读基线</Tag></header>
  <section><h3>版本化输入</h3><dl className={css.professionalFields}>{([['交付协议',input.agreementRef],['业务意图',input.intentRef],['语义规格',input.semanticRef],['方案',input.proposalRef]] as const).map(([label,ref])=><div key={label}><dt>{label}</dt><dd>{refText(ref)}</dd></div>)}</dl></section>
  <section><h3>数据来源与字段映射 · {input.bindings.length}</h3>{input.bindings.length===0&&<p>未声明来源绑定。</p>}{input.bindings.map((source,i)=><details key={i} className={css.inputCard} open={i===0}>
    <summary>{refText(source.assetRef)} · {assessments[source.assessment]}</summary>
    <dl className={css.professionalFields}><div><dt>语义实体</dt><dd>{refText(source.entityRef)}</dd></div><div><dt>业务键</dt><dd>{source.businessKeys.join('、')||'未声明'}</dd></div><div><dt>粒度</dt><dd>{source.grain.join('、')||'未声明'}</dd></div><div><dt>时间规则</dt><dd>{source.temporalRule}</dd></div></dl>
    <div className={css.inputTableWrap}><table className={css.inputTable}><thead><tr><th>语义字段</th><th>物理字段</th><th>转换</th></tr></thead><tbody>{source.fieldMappings.map((field,j)=><tr key={j}><td>{field.semanticField}</td><td>{field.physicalField}</td><td>{field.transform??'未声明'}</td></tr>)}</tbody></table></div>
    {source.evidenceRefs.length>0&&<small>来源证据：{source.evidenceRefs.map(refText).join('；')}</small>}
   </details>)}</section>
  <section><h3>验证义务 · {input.obligations.length}</h3>{!input.obligations.length&&<p>本输入未声明验证义务。</p>}{input.obligations.map((o,i)=><details className={css.inputCard} key={i} data-obligation-id={o.id} data-obligation-focus={located===o.id||undefined} ref={located===o.id?target:undefined}><summary>{o.assertion} · {phases[o.requiredBefore]}{o.critical?' · 关键':''}</summary><dl className={css.professionalFields}><div><dt>检查对象</dt><dd>{refText(o.subjectRef)}</dd></div><div><dt>方法引用</dt><dd>{o.methodRef}</dd></div><div><dt>责任角色</dt><dd>{o.ownerRole}</dd></div><div><dt>期望结果</dt><dd><code>{JSON.stringify(o.expected)}</code></dd></div></dl><small>契约要求，不代表已经验证或通过。</small></details>)}</section>
  <section><h3>待处理及证据引用</h3><dl className={css.professionalFields}><div><dt>延期问题</dt><dd>{input.deferredIssueIds.join('、')||'无声明'}</dd></div><div><dt>依赖组件</dt><dd>{input.dependencyIds.join('、')||'无声明'}</dd></div><div><dt>证据</dt><dd>{input.evidenceRefs.map(refText).join('；')||'无声明'}</dd></div><div><dt>决策</dt><dd>{input.decisionRefs.map(refText).join('；')||'无声明'}</dd></div></dl></section>
  <details><summary>原始交付输入包</summary><JsonTree label="绑定交接的正式输入" data={input.raw} labels={treeLabels}/></details>
 </section>
}
