/** Host-only adapter for existing MCP/API capabilities. No credentials, raw
 * SQL, tool names, or principal are selected by model input. */
const text=x=>typeof x==='string'&&x.trim().length>0
const fail=code=>{throw Object.assign(Error(code),{code})}
const kinds=new Set(['ASSET','SEMANTIC','HISTORY','LINEAGE','EXPERIENCE'])
const ruleId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x)
const allowed=(s,p,d)=>s?.access==='ALLOW'&&s.status==='ACTIVE'&&s.tenantId===p.tenantId&&p.projectIds?.includes(s.projectId)&&s.demandId===d&&kinds.has(s.kind)&&text(s.id)&&Number.isSafeInteger(s.revision)&&s.revision>0&&text(s.locator)
function scope(input){
 const p=input.principal
 if(!p?.roles?.includes('DATA_BP')||!text(p.tenantId)||!text(p.actorId)||!text(input.demandId))fail('FORBIDDEN')
 input.signal?.throwIfAborted()
}
export function createEnterpriseContextAdapter({search,resolve,profile,trial,verify}={}){
 if(typeof search!=='function'||typeof resolve!=='function')fail('ADAPTER_REQUIRED')
 async function resolveSource(input){
  scope(input)
  const {principal,demandId,sourceId,sourceRevision,signal}=input
  if(!text(sourceId)||!Number.isSafeInteger(sourceRevision)||sourceRevision<1)fail('INVALID_SOURCE')
  const s=await resolve({principal,demandId,sourceId,sourceRevision,signal})
  signal?.throwIfAborted()
  if(!allowed(s,principal,demandId)||s.id!==sourceId||s.revision!==sourceRevision)fail('SOURCE_SCOPE_MISMATCH')
  return structuredClone(s)
 }
 async function execute(input,fn,extra={}){
  if(typeof fn!=='function')fail('CAPABILITY_UNAVAILABLE')
  const source=await resolveSource(input)
  const result=await fn({principal:input.principal,demandId:input.demandId,source,...extra,signal:input.signal})
  input.signal?.throwIfAborted()
  if(result?.sourceId!==source.id||result.revision!==source.revision||Buffer.byteLength(JSON.stringify(result),'utf8')>32768)fail('SOURCE_SCOPE_MISMATCH')
  return {...result,assurance:'RETRIEVED_NOT_VERIFIED',authorized:false}
 }
 return Object.freeze({
  connector:{async search(input){
   scope(input)
   if(input.tenantId!==input.principal.tenantId||!kinds.has(input.kind)||!text(input.query)||input.query.length>4096||!Number.isSafeInteger(input.limit)||input.limit<1||input.limit>100)fail('INVALID_QUERY')
   const hits=await search({...input,limit:Math.min(input.limit,20)})
   input.signal?.throwIfAborted()
   if(!Array.isArray(hits)||hits.length>1000)fail('INVALID_SOURCE_RESULT')
   return hits.filter(s=>allowed(s,input.principal,input.demandId)&&s.kind===input.kind&&text(s.summary)).slice(0,Math.min(input.limit,20)).map(s=>({id:s.id,kind:s.kind,revision:s.revision,summary:s.summary.slice(0,4096),locator:s.locator,status:s.status,access:s.access,...(Number.isFinite(s.score)?{score:s.score}:{})}))
  }},
  ...(typeof profile==='function'?{profileData:input=>execute(input,profile)}:{}),
  ...(typeof trial==='function'?{trialData:input=>{if(!ruleId(input.rule))return Promise.reject(Error('INVALID_RULE'));return execute(input,trial,{rule:input.rule})}}:{}),
  ...(typeof verify==='function'?{async verifier({principal,demandId,candidate,signal}){
   const source=await resolveSource({principal,demandId,sourceId:candidate.sourceId,sourceRevision:candidate.revision,signal})
   if(candidate.locator!==source.locator)fail('SOURCE_SCOPE_MISMATCH')
   const result=await verify({principal,demandId,source,candidate:structuredClone(candidate),signal})
   signal?.throwIfAborted()
   if(result?.access!=='ALLOW'||result.sourceId!==source.id||result.revision!==source.revision||result.locator!==source.locator||result.rule!==candidate.rule||result.independent!==true||!text(result.method)||!['PASS','FAIL'].includes(result.outcome))fail('UNVERIFIED_SOURCE')
   return result
  }}:{})
 })
}
