// Bounded synthetic data investigation; no arbitrary SQL or production access.
const contracts=Object.freeze([
 {contract:'C01',revision:1,account:'A01',status:'ACTIVE'},
 {contract:'C01',revision:2,account:'A01',status:'CANCELLED'},
 {contract:'C02',revision:1,account:'A02',status:'ACTIVE'},
 {contract:'C03',revision:1,account:'A02',status:'ACTIVE'}
])
export function profileFixtureContracts({principal,sourceId,sourceRevision,signal}){
 signal?.throwIfAborted()
 if(principal?.tenantId!=='local-fixture'||principal.actorId!=='local-bp'||!principal.roles?.includes('DATA_BP')||!principal.projectIds?.includes('local-project'))throw Error('FORBIDDEN')
 if(sourceId!=='contract-history'||sourceRevision!==1)throw Error('SOURCE_NOT_FOUND_OR_STALE')
 const groups=new Map()
 for(const row of contracts){const list=groups.get(row.contract)??[];list.push(row);groups.set(row.contract,list)}
 const latest=[...groups.values()].map(rows=>rows.reduce((a,b)=>a.revision>b.revision?a:b))
 return {sourceId,sourceRevision,rowCount:contracts.length,distinctContracts:groups.size,multiRevisionContracts:[...groups].filter(([,rows])=>rows.length>1).map(([id])=>id),latestActiveContracts:latest.filter(r=>r.status==='ACTIVE').length,latestCancelledContracts:latest.filter(r=>r.status==='CANCELLED').length,assurance:'SYNTHETIC_PROFILE_NOT_INDEPENDENT_VERIFICATION',authorized:false}
}

/** Synthetic identity mapping profile; ambiguity is not resolved by selecting an arbitrary match. */
export function profileFixtureIdentity({principal,sourceId,sourceRevision,signal}){
 signal?.throwIfAborted()
 if(principal?.tenantId!=='local-fixture'||principal.actorId!=='local-bp'||!principal.roles?.includes('DATA_BP')||!principal.projectIds?.includes('local-project'))throw Error('FORBIDDEN')
 if(sourceId!=='contract-lineage'||sourceRevision!==1)throw Error('SOURCE_NOT_FOUND_OR_STALE')
 const accounts=['A01','A02','A03']
 const mapping=[['A01','B01'],['A02','B02'],['A02','B03'],['A02','B03']]
 const matches=accounts.map(account=>({account,entities:[...new Set(mapping.filter(([a])=>a===account).map(([,b])=>b))].sort()}))
 return {sourceId,sourceRevision,accountCount:accounts.length,uniqueMatchCount:matches.filter(x=>x.entities.length===1).length,unmappedAccounts:matches.filter(x=>x.entities.length===0).map(x=>x.account),ambiguousAccounts:matches.filter(x=>x.entities.length>1),duplicateMappingRows:mapping.length-new Set(mapping.map(x=>JSON.stringify(x))).size,assurance:'SYNTHETIC_PROFILE_NOT_INDEPENDENT_VERIFICATION',authorized:false}
}
export function profileFixtureSource(input){
 return input.sourceId==='contract-lineage'?profileFixtureIdentity(input):profileFixtureContracts(input)
}

/** Read-only trial of an explicit candidate rule, not an acceptance decision. */
export function trialFixtureContracts(input){
 profileFixtureContracts(input)
 const {rule,sourceId,sourceRevision,signal}=input
 if(!['RAW_ROWS','LATEST_ACTIVE_CONTRACTS','LATEST_ACTIVE_ACCOUNTS'].includes(rule))throw Error('UNSUPPORTED_TRIAL_RULE')
 const latest=new Map()
 for(const row of contracts){signal?.throwIfAborted();if(!latest.has(row.contract)||latest.get(row.contract).revision<row.revision)latest.set(row.contract,row)}
 const active=[...latest.values()].filter(row=>row.status==='ACTIVE')
 const keys=rule==='RAW_ROWS'?contracts.map(row=>row.contract+':'+row.revision):rule==='LATEST_ACTIVE_CONTRACTS'?active.map(row=>row.contract):[...new Set(active.map(row=>row.account))]
 return {sourceId,sourceRevision,rule,count:keys.length,keys:keys.sort(),assurance:'SYNTHETIC_TRIAL_NOT_INDEPENDENT_VERIFICATION',authorized:false}
}
