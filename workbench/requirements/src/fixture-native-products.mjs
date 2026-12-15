import {createSqliteDemandStore} from './sqlite-commands.mjs'
import {recordFixtureQuality,fixtureQualityPolicy} from './fixture-quality-execution.mjs'
const owner={tenantId:'local-fixture',actorId:'fixture-product-owner',roles:['DATA_OWNER'],domainIds:['sales']}
const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'fixture-renewal-contract',version:'1.0.0',domain:'sales',description:{purpose:'Monthly distinct CRM customer renewal count, latest active contract revision, exclude cancelled contracts'},schema:[{name:'renewal',dataGranularityDescription:'One CRM account per month',properties:[{name:'account_id',logicalType:'string'},{name:'month',logicalType:'string'}],quality:[{type:'sql',query:'SELECT COUNT(*) FROM duplicates',mustBe:0}]}],slaProperties:[{property:'freshness',value:15,unit:'min'}],servers:[{server:'fixture',type:'custom'}]}
const product={apiVersion:'v1.1.0',kind:'DataProduct',id:'fixture-renewal-product',version:'1.0.0',domain:'sales',description:{purpose:'Monthly CRM customer renewal analysis'},team:{name:'sales-data'},outputPorts:[{id:'monthly',name:'monthly',contractId:contract.id,version:contract.version}]}
export async function seedFixtureNativeProducts(path){
 const store=createSqliteDemandStore(path)
 try{
  store.registerNativeRevision(owner,{domainId:'sales',document:contract})
  const {ref}=store.registerNativeRevision(owner,{domainId:'sales',document:product})
  const prepared=store.prepareNativeRelease(owner,{productRef:ref})
  await recordFixtureQuality(store,owner,{productRef:ref})
  store.publishNativeRelease(owner,{productRef:ref,subjectHash:prepared.subjectHash},({principal,subjectHash,qualityEvidence})=>({qualityEvidenceHash:qualityEvidence.batchHash,actorId:principal.actorId,subjectHash,humanConfirmed:true,sourcesCurrent:true,authorizationId:'fixture-release-only',verification:{subjectHash,independent:true,status:'PASS',evidenceRef:'fixture:isolated-sqlite',portIds:['monthly']}}),fixtureQualityPolicy)
 }finally{store.close()}
}
export function authorizeFixtureProductMetadata({principal,projectId,productRef,portId}){
 if(principal.tenantId!=='local-fixture'||principal.actorId!=='local-bp'||!principal.roles.includes('DATA_BP')||projectId!=='local-project'||productRef.id!==product.id||productRef.version!==product.version||portId!=='monthly')return {decision:'DENY'}
 return {decision:'ALLOW',tenantId:principal.tenantId,actorId:principal.actorId,projectId,productRef,portId}
}
