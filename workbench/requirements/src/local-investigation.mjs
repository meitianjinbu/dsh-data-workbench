import {createHash} from 'node:crypto'
import {open} from 'node:fs/promises'
import {isAbsolute} from 'node:path'
const text=x=>typeof x==='string'&&x.trim().length>0
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const scalar=x=>x===null||['string','boolean'].includes(typeof x)||typeof x==='number'&&Number.isFinite(x)
const fail=code=>{throw Object.assign(Error(code),{code})}
const canonical=x=>Array.isArray(x)?x.map(canonical):obj(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x
export const snapshotDigest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex')
const kinds=['ASSET','SEMANTIC','HISTORY','LINEAGE','EXPERIENCE']
const fields=(row,keys)=>keys.map(k=>{if(!Object.hasOwn(row,k)||row[k]===null)fail('INVALID_ROW_KEY');return row[k]})
const key=(row,keys)=>JSON.stringify(fields(row,keys))
const names=x=>Array.isArray(x)&&x.length>0&&x.length<=16&&x.every(text)&&new Set(x).size===x.length
function validateRule(r){
 if(!obj(r)||!text(r.id)||r.id.length>128||Object.keys(r).some(k=>!['id','latest','where','measure'].includes(k))||!obj(r.measure)||!['COUNT','DISTINCT','SUM'].includes(r.measure.op))fail('INVALID_RULE')
 if(r.latest!==undefined&&(!obj(r.latest)||!names(r.latest.keys)||!text(r.latest.order)))fail('INVALID_RULE')
 if(r.where!==undefined&&(!obj(r.where)||!Object.values(r.where).every(scalar)))fail('INVALID_RULE')
 if(r.measure.op==='DISTINCT'&&!names(r.measure.keys)||r.measure.op==='SUM'&&!text(r.measure.field))fail('INVALID_RULE')
}
function calculate(rows,r,signal){
 let selected=rows
 if(r.latest){
  const latest=new Map()
  for(const row of rows){
   signal?.throwIfAborted()
   const k=key(row,r.latest.keys),order=row[r.latest.order]
   if(!Number.isSafeInteger(order))fail('INVALID_REVISION')
   const old=latest.get(k)
   if(old&&old[r.latest.order]===order)fail('AMBIGUOUS_LATEST')
   if(!old||old[r.latest.order]<order)latest.set(k,row)
  }
  selected=[...latest.values()]
 }
 if(r.where)selected=selected.filter(row=>Object.entries(r.where).every(([k,v])=>Object.hasOwn(row,k)&&row[k]===v))
 if(r.measure.op==='COUNT')return selected.length
 if(r.measure.op==='DISTINCT')return new Set(selected.map(row=>key(row,r.measure.keys))).size
 let sum=0
 for(const row of selected){
  signal?.throwIfAborted()
  const value=row[r.measure.field]
  if(!Number.isSafeInteger(value)||!Number.isSafeInteger(sum+value))fail('INVALID_MEASURE')
  sum+=value
 }
 return sum
}
// Independent expectation checks use a separately authored control value pinned to
// the exact snapshot AND rule. They prove equality to that control, not business truth.
export function createLocalInvestigation({sources,expectations}={}){
 if(!Array.isArray(sources)||sources.length>128||!Array.isArray(expectations)||expectations.length>512)fail('INVALID_SOURCE_CATALOG')
 const catalog=structuredClone(sources),controls=structuredClone(expectations)
 const seen=new Set()
 for(const s of catalog){
  if(!obj(s)||!text(s.id)||!text(s.tenantId)||!text(s.projectId)||!text(s.summary)||!kinds.includes(s.kind)||!Number.isSafeInteger(s.revision)||s.revision<1||!names(s.actorIds)||!Array.isArray(s.rows)||s.rows.length>20000||!s.rows.every(row=>obj(row)&&Object.values(row).every(scalar))||!names(s.keys)||!Array.isArray(s.rules)||s.rules.length>64)fail('INVALID_SOURCE')
  if(snapshotDigest(s.rows)!==s.contentHash)fail('SOURCE_HASH_MISMATCH')
  const k=JSON.stringify([s.tenantId,s.id,s.revision]);if(seen.has(k))fail('DUPLICATE_SOURCE');seen.add(k)
  for(const r of s.rules)validateRule(r)
  if(new Set(s.rules.map(r=>r.id)).size!==s.rules.length)fail('DUPLICATE_RULE')
 }
 const can=(s,p)=>p?.roles?.includes('DATA_BP')&&p.tenantId===s.tenantId&&p.projectIds?.includes(s.projectId)&&s.actorIds.includes(p.actorId)
 const locator=s=>'snapshot:'+s.contentHash
 const resolve=({principal,sourceId,sourceRevision,signal})=>{
  signal?.throwIfAborted()
  const s=catalog.find(s=>s.tenantId===principal?.tenantId&&s.id===sourceId&&s.revision===sourceRevision)
  if(!s)fail('SOURCE_NOT_FOUND_OR_STALE')
  if(!can(s,principal))fail('FORBIDDEN')
  return s
 }
 const ruleOf=(s,id)=>{const r=s.rules.find(r=>r.id===id);if(!r)fail('UNSUPPORTED_TRIAL_RULE');return r}
 return Object.freeze({
  connector:{async search({principal,tenantId,kind,query,limit,signal}){
   signal?.throwIfAborted()
   if(tenantId!==principal?.tenantId||!text(query)||!Number.isSafeInteger(limit)||limit<1)fail('INVALID_QUERY')
   const q=query.toLowerCase()
   return catalog.filter(s=>can(s,principal)&&s.kind===kind&&(s.id.toLowerCase().includes(q)||s.summary.toLowerCase().includes(q))).slice(0,Math.min(limit,20)).map(s=>({id:s.id,kind:s.kind,revision:s.revision,summary:s.summary,locator:locator(s),status:'ACTIVE',access:'ALLOW'}))
  }},
  async profileData(input){
   const s=resolve(input),keys=new Set();let nullKeyRows=0,duplicateKeyRows=0
   for(const row of s.rows){
    input.signal?.throwIfAborted()
    if(s.keys.some(k=>!Object.hasOwn(row,k)||row[k]===null)){nullKeyRows++;continue}
    const k=key(row,s.keys);if(keys.has(k))duplicateKeyRows++;keys.add(k)
   }
   return {sourceId:s.id,sourceRevision:s.revision,contentHash:s.contentHash,rowCount:s.rows.length,distinctKeys:keys.size,nullKeyRows,duplicateKeyRows,rules:s.rules.map(r=>({id:r.id,ruleHash:snapshotDigest(r),definition:r})),assurance:'RETRIEVED_NOT_VERIFIED',authorized:false}
  },
  async trialData(input){
   const s=resolve(input),r=ruleOf(s,input.rule)
   return {sourceId:s.id,sourceRevision:s.revision,contentHash:s.contentHash,rule:r.id,ruleHash:snapshotDigest(r),value:calculate(s.rows,r,input.signal),assurance:'RETRIEVED_NOT_VERIFIED',authorized:false}
  },
  async verifier({candidate,principal,signal}){
   const s=resolve({principal,sourceId:candidate.sourceId,sourceRevision:candidate.revision,signal}),r=ruleOf(s,candidate.rule)
   if(candidate.locator!==locator(s))fail('SOURCE_HASH_MISMATCH')
   const matches=controls.filter(c=>c.sourceId===s.id&&c.revision===s.revision&&c.contentHash===s.contentHash&&c.ruleId===r.id&&c.ruleHash===snapshotDigest(r)&&text(c.evidenceRef)&&Number.isSafeInteger(c.expected))
   if(matches.length!==1)fail('CAPABILITY_UNAVAILABLE')
   const control=matches[0],value=calculate(s.rows,r,signal)
   return {access:'ALLOW',sourceId:s.id,revision:s.revision,locator:locator(s),rule:r.id,method:'PINNED_INDEPENDENT_CONTROL:'+control.evidenceRef,independent:true,outcome:value===control.expected?'PASS':'FAIL'}
  }
 })
}
export async function loadLocalInvestigation(path){
 if(!text(path)||!isAbsolute(path))fail('INVALID_SOURCE_CATALOG')
 const file=await open(path,'r')
 try{
  const info=await file.stat()
  if(!info.isFile()||info.size>8*1024*1024)fail('INVALID_SOURCE_CATALOG')
  const buffer=Buffer.alloc(info.size+1),{bytesRead}=await file.read(buffer,0,buffer.length,0)
  if(bytesRead!==info.size)fail('SOURCE_CATALOG_CHANGED')
  return createLocalInvestigation(JSON.parse(buffer.subarray(0,bytesRead).toString('utf8')))
 }finally{await file.close()}
}
