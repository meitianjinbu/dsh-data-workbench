import {openSync,closeSync,fstatSync,readSync,realpathSync} from 'node:fs'
import {isAbsolute} from 'node:path'
import {nativeDocumentHash as hash} from './native-contracts.mjs'
const text=x=>typeof x==='string'&&x.trim().length>0
const fail=code=>{throw Object.assign(Error(code),{code})}
const scalar=x=>x===null||['string','boolean'].includes(typeof x)||typeof x==='number'&&Number.isFinite(x)
function read(path){
 const fd=openSync(path,'r')
 try{
  const info=fstatSync(fd)
  if(!info.isFile()||info.size>8*1024*1024)fail('INVALID_DELIVERY_EVIDENCE')
  const bytes=Buffer.alloc(info.size+1)
  let n=0
  while(n<bytes.length){const count=readSync(fd,bytes,n,bytes.length-n,n);if(!count)break;n+=count}
  const after=fstatSync(fd)
  if(n!==info.size||after.size!==info.size||after.mtimeMs!==info.mtimeMs)fail('DELIVERY_EVIDENCE_CHANGED')
  const records=JSON.parse(bytes.subarray(0,n).toString('utf8'))
  if(!Array.isArray(records)||records.length>128)fail('INVALID_DELIVERY_EVIDENCE')
  return records
 }finally{closeSync(fd)}
}
const scope=(x,s)=>x?.tenantId===s.tenantId&&x.projectId===s.projectId&&x.demandId===s.demandId&&x.agreementHash===s.agreementHash
const one=(rows,predicate)=>{const matches=rows.filter(predicate);if(matches.length!==1)fail('DELIVERY_EVIDENCE_UNRESOLVED');return matches[0]}
function rows(record){
 if(!Array.isArray(record?.rows)||record.rows.length>20000||!record.rows.every(r=>r&&typeof r==='object'&&!Array.isArray(r)&&Object.values(r).every(scalar))||!text(record.evidenceRef))fail('INVALID_DELIVERY_EVIDENCE')
 if(hash(record.rows)!==record.contentHash)fail('SOURCE_HASH_MISMATCH')
 return record.rows
}
function assertScope(principal,s){
 if(!principal?.roles?.includes('DATA_BP')||principal.tenantId!==s.tenantId||!principal.projectIds?.includes(s.projectId))fail('FORBIDDEN')
}
/** Local acceptance adapter. Independent control and actual output files are
 * separately provisioned by the trusted host, never writable through Agent tools.
 * Hashes establish integrity/binding, not independent authorship by themselves. */
export function createLocalDeliveryEvidence({controls,outputs}={}){
 if(!text(controls)||!text(outputs)||!isAbsolute(controls)||!isAbsolute(outputs))fail('INVALID_DELIVERY_EVIDENCE')
 const controlPath=realpathSync(controls),outputPath=realpathSync(outputs)
 if(controlPath===outputPath)fail('INDEPENDENT_CONTROL_REQUIRED')
 return Object.freeze({
  verifyConsumption({principal,subject:s,subjectHash}){
   assertScope(principal,s)
   const control=one(read(controlPath),x=>scope(x,s))
   const output=one(read(outputPath),x=>scope(x,s))
   if(output.componentStateHash!==hash(s.currentComponents)||hash(output.productReleases??[])!==hash(s.productReleases??[]))fail('STALE_DELIVERY_EVIDENCE')
   if(!Array.isArray(output.componentResults)||output.componentResults.length!==s.baseline.components.length||!Array.isArray(control.scenarios)||!Array.isArray(output.scenarios))fail('INVALID_DELIVERY_EVIDENCE')
   const componentResults=s.baseline.components.map(c=>{
    const state=one(s.currentComponents,x=>x.componentId===c.id)
    const result=one(output.componentResults,x=>x.componentId===c.id)
    if(state.status!=='HANDED_OFF'||result.componentStateHash!==hash(state)||!Array.isArray(result.checks)||!result.checks.length||new Set(result.checks.map(x=>x?.id)).size!==result.checks.length||!result.checks.every(x=>text(x.id)&&text(x.evidenceRef)&&['PASS','FAIL'].includes(x.status)))fail('STALE_DELIVERY_EVIDENCE')
    return {componentId:c.id,status:result.checks.every(x=>x.status==='PASS')?'PASS':'FAIL',checks:result.checks,componentStateHash:result.componentStateHash}
   })
   const ids=s.baseline.formalAgreement?.consumptionRequirements.map(x=>x.id)??['legacy']
   if(control.scenarios.length!==ids.length||output.scenarios.length!==ids.length)fail('INVALID_DELIVERY_EVIDENCE')
   const scenarios=ids.map(id=>{
    const c=one(control.scenarios,x=>x.consumptionId===id),o=one(output.scenarios,x=>x.consumptionId===id)
    if(c.evidenceRef===o.evidenceRef||!Array.isArray(c.keys)||!c.keys.length||!c.keys.every(text))fail('INDEPENDENT_CONTROL_REQUIRED')
    return {consumptionId:id,expected:rows(c),actual:rows(o),keys:c.keys,evidenceRef:c.evidenceRef,actualEvidenceRef:o.evidenceRef,...(c.emptyExpectationEvidenceRef?{emptyExpectationEvidenceRef:c.emptyExpectationEvidenceRef}:{})}
   })
   return {subjectHash,independent:true,sourcesCurrent:true,evidenceRef:'local-delivery:'+hash([control,output]),componentResults,...(s.baseline.formalAgreement?{scenarios}:scenarios[0])}
  }
 })
}
