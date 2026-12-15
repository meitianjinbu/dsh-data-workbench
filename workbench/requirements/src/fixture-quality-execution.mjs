import {DatabaseSync} from 'node:sqlite'
import {executeContractQuality} from './contract-execution.mjs'
import {nativeDocumentHash} from './native-contracts.mjs'

// Only the explicit fixture data source, not a general-purpose SQL executor.
export const fixtureQualitySource=()=>({id:'fixture:duplicates-empty',version:'1',contentHash:nativeDocumentHash([])})
export const fixtureQualityPolicy=Object.freeze({resolveSource:fixtureQualitySource})
export async function recordFixtureQuality(store,principal,request){
 const prepared=store.prepareNativeQuality(principal,request,fixtureQualitySource)
 const db=new DatabaseSync(':memory:')
 try{
  db.exec('CREATE TABLE duplicates(account_id TEXT); PRAGMA query_only=ON')
  const results=[]
  for(const {portId,plan} of prepared.plans){
   const evidence=await executeContractQuality(plan,async({rule,sourceRef})=>{
    if(rule.query!=='SELECT COUNT(*) FROM duplicates')throw Error('UNSUPPORTED_FIXTURE_SQL')
    const value=db.prepare(rule.query).get()['COUNT(*)']
    return {ruleHash:rule.ruleHash,sourceRef,value,executionRef:'fixture:isolated-sqlite'}
   })
   results.push({portId,evidence})
  }
  const status=results.some(x=>x.evidence.status==='ERROR')?'ERROR':results.some(x=>x.evidence.status==='FAIL')?'FAIL':'PASS'
  const batch={version:1,tenantId:principal.tenantId,productRef:prepared.productRef,subjectHash:prepared.subjectHash,executionHash:prepared.executionHash,results,status,authorized:false}
  return store.recordNativeQuality(principal,request,{...batch,batchHash:nativeDocumentHash(batch)},fixtureQualitySource)
 }finally{db.close()}
}
