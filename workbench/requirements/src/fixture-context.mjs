// Synthetic, opt-in local context. Never a production source or independent verifier.
const rows=Object.freeze([
 {id:'sales-renewal',kind:'SEMANTIC',revision:1,summary:'Sales renewal counts renewed customer relationships; customer identity is CRM account.',locator:'fixture:semantic/sales',status:'ACTIVE',access:'ALLOW'},
 {id:'finance-renewal',kind:'SEMANTIC',revision:1,summary:'Finance renewal measures renewed contract value; identity is billing entity.',locator:'fixture:semantic/finance',status:'ACTIVE',access:'ALLOW'},
 {id:'contract-history',kind:'ASSET',revision:1,summary:'Contract revision history, not one row per contract. Includes cancelled revisions.',locator:'fixture:asset/contracts',status:'ACTIVE',access:'ALLOW'},
 {id:'finance-adjustments',kind:'ASSET',revision:1,summary:'Signed finance postings and adjustment references; negative amounts require classification before aggregation.',locator:'fixture:asset/finance-adjustments',status:'ACTIVE',access:'ALLOW'},
 {id:'contract-lineage',kind:'LINEAGE',revision:1,summary:'CRM account and billing entity require an explicit identity mapping.',locator:'fixture:lineage/contracts',status:'ACTIVE',access:'ALLOW'}
])
export function createFixtureContext(){
 return {async search({kind,principal,tenantId,query,limit,signal}){
  signal?.throwIfAborted()
  if(tenantId!=='local-fixture'||principal?.tenantId!==tenantId||principal.actorId!=='local-bp'||!principal.roles?.includes('DATA_BP')||!principal.projectIds?.includes('local-project'))return []
  if(typeof query!=='string'||!query.trim()||!Number.isSafeInteger(limit)||limit<1)return []
  return rows.filter(row=>row.kind===kind).slice(0,Math.min(limit,20)).map(row=>({...row}))
 }}
}
