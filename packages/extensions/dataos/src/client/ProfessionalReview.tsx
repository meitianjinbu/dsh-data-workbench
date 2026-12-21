import {Tag} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {ProfessionalWorkItem} from '../types.ts'
import {professionalRole,projectProfessionalReview} from './professional-context.ts'
import css from './Workbench.module.css'
const phases:Record<string,string>={BASELINE:'基线前',HANDOFF:'交接前',ACCEPTANCE:'验收前',OPERATE:'运行前'}
type Review=Extract<NonNullable<ReturnType<typeof projectProfessionalReview>>,{status:'declared'}>
type Obligation=Review['own'][number]

/** Locate a declared obligation in the formal input, without granting or
 * implying independent verification, runtime access or a repair action.
 * @param props - exact handoff and its local obligation locator.
 * @returns role-specific review within the specification pane. */
export function ProfessionalReview({item,onLocateObligation}:{item:ProfessionalWorkItem;onLocateObligation:(id:string)=>void}){
 const review=projectProfessionalReview(item)
 if(!review)return null
 if(review.status==='input-unavailable')return <section className={css.professionalReview} aria-label={review.title}>
  <header><h3>{review.title}</h3><Tag tone="neutral">正式输入不可核对</Tag></header>
  <p>无可核对的正式输入，不能判断本角色的契约义务。</p>
 </section>
 const row=(o:Obligation,other:boolean)=><li key={o.id}>
  <button type="button" className={css.reviewLocate} aria-label={'定位义务：'+o.assertion} onClick={()=>onLocateObligation(o.id)}>
   <span>{o.assertion}</span><span aria-hidden="true" className={css.reviewArrow}>↗</span>
  </button>
  <div className={css.reviewMeta}>{o.critical&&<Tag tone="warning">关键</Tag>}<span>{phases[o.requiredBefore]??o.requiredBefore}</span>{other&&<span>{professionalRole(o.ownerRole)}</span>}</div>
 </li>
 return <section className={css.professionalReview} aria-label={review.title}>
  <header><h3>{review.title}</h3><Tag tone="neutral">契约义务 · 未核验</Tag></header>
  {review.own.length?<ul className={css.reviewList}>{review.own.map(o=>row(o,false))}</ul>:<p>本输入未声明当前责任角色的核查义务。</p>}
  {review.other.length>0&&<details className={css.reviewOthers}><summary>其他角色义务 · {review.other.length}</summary><ul className={css.reviewList}>{review.other.map(o=>row(o,true))}</ul></details>}
 </section>
}
