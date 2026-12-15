import {openSync,readSync,fstatSync,closeSync,realpathSync} from 'node:fs'
import {isAbsolute,resolve,relative,sep} from 'node:path'
import {nativeDocumentHash as hash} from './native-contracts.mjs'
const text=x=>typeof x==='string'&&x.trim().length>0
const fail=code=>{throw Object.assign(Error(code),{code})}
const specs={authorizeBaseline:['sourcesCurrent','specificationValidated','referencesResolved'],authorizeResolution:['sourcesCurrent'],authorizeHandoff:['sourcesCurrent','dependenciesReady'],authorizeRepair:['sourcesCurrent','dependenciesReady'],authorizeFulfillment:['sourcesCurrent']}
function load(path){
 const fd=openSync(path,'r')
 try{
  const stat=fstatSync(fd)
  if(!stat.isFile()||stat.size>8*1024*1024)fail('INVALID_REVIEW_EVIDENCE')
  const b=Buffer.alloc(stat.size+1);let n=0
  while(n<b.length){const k=readSync(fd,b,n,b.length-n,n);if(!k)break;n+=k}
  const after=fstatSync(fd)
  if(n!==stat.size||after.mtimeMs!==stat.mtimeMs||after.size!==stat.size)fail('REVIEW_EVIDENCE_CHANGED')
  return JSON.parse(b.subarray(0,n).toString('utf8'))
 }finally{closeSync(fd)}
}
function contained(root,path){
 const rel=relative(root,path)
 return rel!==''&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep)
}
/** Local-only trusted review records, provisioned outside model tools.
 * A separate reviewer ID is an explicit declaration, not proof of identity;
 * enterprise authority must replace this adapter with authenticated evidence. */
export function createLocalAuthorizationEvidence({path,artifactRoot}={}){
 if(!text(path)||!isAbsolute(path)||!text(artifactRoot)||!isAbsolute(artifactRoot))fail('INVALID_REVIEW_EVIDENCE')
 const reviewPath=realpathSync(path),root=realpathSync(artifactRoot)
 return Object.freeze(Object.fromEntries(Object.entries(specs).map(([operation,required])=>[operation,({principal,subject,subjectHash})=>{
  if(!principal?.roles?.includes('DATA_BP')||principal.tenantId!==subject.tenantId||!principal.projectIds?.includes(subject.projectId))return null
  const records=load(reviewPath)
  if(!Array.isArray(records)||records.length>1000)fail('INVALID_REVIEW_EVIDENCE')
  const matches=records.filter(x=>x?.operation===operation&&x.tenantId===subject.tenantId&&x.projectId===subject.projectId&&x.demandId===subject.demandId&&x.subjectHash===subjectHash)
  if(matches.length!==1)return null
  const record=matches[0]
  if(!text(record.reviewerId)||record.reviewerId===principal.actorId||!text(record.evidenceRef)||!required.every(k=>record.checks?.[k]===true))return null
  const proof={subjectHash,evidenceRef:record.evidenceRef,reviewerId:record.reviewerId,reviewEvidenceHash:hash(record),...Object.fromEntries(required.map(k=>[k,true]))}
  if(operation==='authorizeHandoff'||operation==='authorizeRepair'){
   if(!text(record.artifact?.path)||isAbsolute(record.artifact.path))return null
   const target=realpathSync(resolve(root,record.artifact.path))
   if(!contained(root,target)||target===reviewPath)fail('INVALID_ARTIFACT_PATH')
   if(hash(load(target))!==record.artifact.contentHash)fail('ARTIFACT_HASH_MISMATCH')
   proof.implementationRef='local-json:'+record.artifact.contentHash
   if(operation==='authorizeHandoff'){
    if(!text(record.ownerRole))return null
    proof.ownerRole=record.ownerRole
    if(record.developmentContext!==undefined)proof.developmentContext=structuredClone(record.developmentContext)
   }
  }
  return proof
 }])) )
}
