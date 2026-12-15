const bp=p=>p?.tenantId==='local-fixture'&&p.actorId==='local-bp'&&p.roles.includes('DATA_BP')
export function authorizeMetadata(){return {decision:'DENY'}}
export function authorizeChange({principal,subject,subjectHash}){
 if(!bp(principal)||subject.projectId!=='local-project'||subject.demandId!=='local-demand'||subject.action!=='CREATE'||subject.targetProductRef?.id!=='new-account-product'||subject.targetProductRef?.domainId!=='sales'||subject.targetProductRef?.version!=='1.0.0')return {decision:'DENY'}
 return {decision:'ALLOW',tenantId:principal.tenantId,actorId:principal.actorId,domainId:'sales',subjectHash,authorizationId:'fixture-new-product-delegation'}
}
