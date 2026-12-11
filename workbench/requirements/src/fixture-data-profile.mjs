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
