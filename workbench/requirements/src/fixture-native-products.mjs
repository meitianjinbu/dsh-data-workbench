import {createSqliteDemandStore} from './sqlite-commands.mjs'
import {recordFixtureQuality,fixtureQualityPolicy} from './fixture-quality-execution.mjs'
const owner={tenantId:'local-fixture',actorId:'fixture-product-owner',roles:['DATA_OWNER'],domainIds:['sales']}
const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'fixture-renewal-contract',version:'1.0.0',domain:'sales',description:{purpose:'Monthly distinct CRM customer renewal count, latest active contract revision, exclude cancelled contracts'},schema:[{name:'renewal',dataGranularityDescription:'One CRM account per month',properties:[{name:'account_id',logicalType:'string'},{name:'month',logicalType:'string'}],quality:[{type:'sql',query:'SELECT COUNT(*) FROM duplicates',mustBe:0}]}],slaProperties:[{property:'freshness',value:15,unit:'min'}],servers:[{server:'fixture',type:'custom'}]}
const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'fixture-renewal-product',version:'1.0.0',domain:'sales',description:{purpose:'Monthly CRM customer renewal analysis'},team:{name:'sales-data'},outputPorts:[{id:'monthly',name:'monthly',contractId:contract.id,version:contract.version}]}
const extendedContract={...contract,version:'2.0.0',description:{purpose:'Daily distinct CRM renewal accounts, exclude cancelled contracts'},schema:[{...contract.schema[0],dataGranularityDescription:'One CRM account per day',properties:[{name:'account_id',logicalType:'string'},{name:'day',logicalType:'string'}]}]}
const financeContract={...contract,id:'fixture-finance-renewal-contract',description:{purpose:'Monthly finance signed renewal amount, including linked reversals'},schema:[{...contract.schema[0],dataGranularityDescription:'One finance account per month',properties:[{name:'account_id',logicalType:'string'},{name:'month',logicalType:'string'},{name:'signed_amount',logicalType:'number'}]}]}
const extendedProduct={...product,version:'2.0.0',description:{purpose:'Daily CRM renewal analysis'},outputPorts:[{id:'daily',name:'daily',contractId:extendedContract.id,version:extendedContract.version}]}
const financeProduct={...product,id:'fixture-finance-renewal-product',description:{purpose:'Monthly finance signed renewal amount'},outputPorts:[{id:'monthly',name:'monthly',contractId:financeContract.id,version:financeContract.version}]}
export async function seedFixtureNativeProducts(path){
 const store=createSqliteDemandStore(path)
 try{
  store.registerNativeRevision(owner,{domainId:'sales',document:contract})
  const {ref}=store.registerNativeRevision(owner,{domainId:'sales',document:product})
  const prepared=store.prepareNativeRelease(owner,{productRef:ref})
  let existing
  try{existing=store.getNativeRelease(owner,ref)}catch(e){if(e.code!=='NOT_FOUND')throw e}
  if(!existing){
  await recordFixtureQuality(store,owner,{productRef:ref})
  store.publishNativeRelease(owner,{productRef:ref,subjectHash:prepared.subjectHash},({principal,subjectHash,qualityEvidence})=>({qualityEvidenceHash:qualityEvidence.batchHash,actorId:principal.actorId,subjectHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'fixture-release-only',verification:{subjectHash,independent:true,status:'PASS',evidenceRef:'fixture:isolated-sqlite',portIds:['monthly']}}),fixtureQualityPolicy)
  }
  for(const document of [extendedContract,financeContract,extendedProduct,financeProduct])store.registerNativeRevision(owner,{domainId:'sales',document})
 }finally{store.close()}
}
export function authorizeFixtureProductMetadata({principal,projectId,productRef,portId}){
 if(principal.tenantId!=='local-fixture'||principal.actorId!=='local-bp'||!principal.roles.includes('DATA_BP')||projectId!=='local-project'||productRef.id!==product.id||productRef.version!==product.version||portId!=='monthly')return {decision:'DENY'}
 return {decision:'ALLOW',tenantId:principal.tenantId,actorId:principal.actorId,projectId,productRef,portId}
}

const fixtureBP=p=>p?.tenantId==='local-fixture'&&p.actorId==='local-bp'&&p.roles.includes('DATA_BP')
const fixtureCandidate=ref=>ref?.domainId==='sales'&&((ref.id===extendedProduct.id&&ref.version===extendedProduct.version)||(ref.id===financeProduct.id&&ref.version===financeProduct.version))
export function authorizeFixtureCandidateMetadata({principal,projectId,demandId,productRef}){
 if(!fixtureBP(principal)||projectId!=='local-project'||demandId!=='local-demand'||!fixtureCandidate(productRef))return {decision:'DENY'}
 return {decision:'ALLOW',tenantId:principal.tenantId,actorId:principal.actorId,projectId,demandId,productRef}
}
export function authorizeFixtureProductChange({principal,subject,subjectHash}){
 if(!fixtureBP(principal)||subject.projectId!=='local-project'||subject.demandId!=='local-demand'||!fixtureCandidate(subject.targetProductRef)||subject.action!==(subject.targetProductRef.id===product.id?'EXTEND':'CREATE'))return {decision:'DENY'}
 return {decision:'ALLOW',tenantId:principal.tenantId,actorId:principal.actorId,domainId:subject.targetProductRef.domainId,subjectHash,authorizationId:'fixture-proposal-delegation'}
}
