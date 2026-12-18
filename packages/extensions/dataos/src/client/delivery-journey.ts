import type {AnalysisSnapshot,DemandVerificationSummary} from '../types.ts'
type Stage={id:'analysis'|'baseline'|'handoff'|'verification'|'fulfillment';label:string;value:string;tone:'neutral'|'active'|'warning'|'observed'}
type Journey={stages:Stage[];matchingVerification?:DemandVerificationSummary}
const stage=(id:Stage['id'],label:string,value:string,tone:Stage['tone']='neutral'):Stage=>({id,label,value,tone})
/** Observed domain state only. A record, handoff or historical PASS is not release authority. */
export function deliveryJourney(analysis:AnalysisSnapshot):Journey {
 const phase=analysis.demandStatus??''
 const d=analysis.deliverySnapshot,h=analysis.verificationHistory
 const postBaseline=['BASELINED','HANDED_OFF','FULFILLED','CLOSED'].includes(phase)
 const preliminary=['DRAFT','ANALYZING','READY_FOR_REVIEW','CANCELLED'].includes(phase)
 const matchingVerification=d&&h?.records.find(r=>r.agreementHash===d.agreementHash)
 const invalid=d?.components.filter(c=>c.state==='INVALIDATED').length??0
 const handed=d?.components.filter(c=>c.state==='HANDED_OFF'||c.state==='REHANDED_OFF').length??0
 const review=phase==='READY_FOR_REVIEW'
 const stages:Stage[]=[
  stage('analysis','需求分析',phase==='CANCELLED'?'已取消':postBaseline?'已进入后续阶段':review?'待评审':phase==='ANALYZING'?'分析中':phase==='DRAFT'?'待分析':'状态不可用',phase==='ANALYZING'||review?'active':'neutral'),
  stage('baseline','契约基线',d?'基线 r'+d.agreementRevision:preliminary?'尚未基线化':'证据不可用',d?'observed':'neutral'),
  stage('handoff','组件交接',d?(invalid?invalid+' 待修复':d.hasMore?'已显示 '+handed+' 项交接':handed+'/'+d.components.length+' 已交接'):preliminary?'等待基线':'证据不可用',invalid?'warning':d?'observed':'neutral'),
  stage('verification','消费验收',matchingVerification?(matchingVerification.componentStatus==='PASS'&&matchingVerification.consumptionStatus==='PASS'?'本基线历史通过':'本基线历史未通过'):h?(h.hasMore?'摘要无本基线记录':'暂无本基线记录'):preliminary?'等待交接':'证据不可用',matchingVerification?(matchingVerification.componentStatus==='PASS'&&matchingVerification.consumptionStatus==='PASS'?'observed':'warning'):'neutral'),
  stage('fulfillment','交付结果',phase==='CLOSED'?'已关闭':phase==='FULFILLED'?'已交付':phase==='CANCELLED'?'已取消':postBaseline||preliminary?'未交付':'状态不可用',phase==='FULFILLED'||phase==='CLOSED'?'observed':'neutral')
 ]
 return {stages,...(matchingVerification?{matchingVerification}:{})}
}
