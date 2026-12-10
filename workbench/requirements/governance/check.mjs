import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const dir=fileURLToPath(new URL('..',import.meta.url));
const root=resolve(dir,'../..');
export const archiveHash='e35b64e033a561529d573e5af5212ed5a2af3e06aab29b6a0cf85a6dda6aa24b';
export const requiredIds=[...Array.from({length:27},(_,i)=>'T'+String(i+1).padStart(2,'0')),...Array.from({length:14},(_,i)=>'DB'+String(i+1).padStart(2,'0')),...Array.from({length:12},(_,i)=>'G'+String(i+1).padStart(2,'0'))];
// Immutable recovery inventory; original V1.1 remains the product authority.
const inventory = [
  {
    "id": "T01",
    "expected": "Natural language, no technical required fields",
    "owner": "R1"
  },
  {
    "id": "T02",
    "expected": "Chat and screenshot facts traceable to originals",
    "owner": "R2"
  },
  {
    "id": "T03",
    "expected": "Reject inappropriate high-ranked source with evidence",
    "owner": "R2"
  },
  {
    "id": "T04",
    "expected": "Contract revisions, duplicate and cancelled states",
    "owner": "R2"
  },
  {
    "id": "T05",
    "expected": "CRM and finance identity distinction",
    "owner": "R2"
  },
  {
    "id": "T06",
    "expected": "Preserve legitimate negative reversal",
    "owner": "R2"
  },
  {
    "id": "T07",
    "expected": "Independent sample reveals incorrect grain",
    "owner": "R2"
  },
  {
    "id": "T08",
    "expected": "Only indispensable business questions",
    "owner": "R3"
  },
  {
    "id": "T09",
    "expected": "Measurable freshness and failure tolerance",
    "owner": "R4"
  },
  {
    "id": "T10",
    "expected": "Reject delivery without evidence or authority",
    "owner": "R4"
  },
  {
    "id": "T11",
    "expected": "Stale confirmation, duplicates, cross-tenant denial",
    "owner": "R3"
  },
  {
    "id": "T12",
    "expected": "Cross-month counterexample invalidates only related dependencies",
    "owner": "R5"
  },
  {
    "id": "T13",
    "expected": "Reuse without development",
    "owner": "R4"
  },
  {
    "id": "T14",
    "expected": "Requester leaves, organizational owner reviews",
    "owner": "R5"
  },
  {
    "id": "T15",
    "expected": "Human wait, restart and bounded execution",
    "owner": "R3"
  },
  {
    "id": "T16",
    "expected": "BI-only work package",
    "owner": "R4"
  },
  {
    "id": "T17",
    "expected": "Application-only work package",
    "owner": "R4"
  },
  {
    "id": "T18",
    "expected": "Data plus BI dependencies and packages",
    "owner": "R4"
  },
  {
    "id": "T19",
    "expected": "API protocol and verification",
    "owner": "R4"
  },
  {
    "id": "T20",
    "expected": "Push deduplication, retry, compensation",
    "owner": "R4"
  },
  {
    "id": "T21",
    "expected": "Temporary export without recurring review",
    "owner": "R4"
  },
  {
    "id": "T22",
    "expected": "Direct reuse, no development package",
    "owner": "R4"
  },
  {
    "id": "T23",
    "expected": "Shared metric consistency across components",
    "owner": "R4"
  },
  {
    "id": "T24",
    "expected": "Wrong dashboard filter fails whole consumption",
    "owner": "R5"
  },
  {
    "id": "T25",
    "expected": "Upstream change invalidates locally",
    "owner": "R5"
  },
  {
    "id": "T26",
    "expected": "Indirect consumption is not inherently valueless",
    "owner": "R5"
  },
  {
    "id": "T27",
    "expected": "Responsibility review when requester leaves",
    "owner": "R5"
  },
  {
    "id": "DB01",
    "expected": "Local SQLite zero external database startup",
    "owner": "R1"
  },
  {
    "id": "DB02",
    "expected": "Both database initialization/migrations",
    "owner": "R1"
  },
  {
    "id": "DB03",
    "expected": "Original input and attachments",
    "owner": "R1"
  },
  {
    "id": "DB04",
    "expected": "State/outbox rollback",
    "owner": "R1"
  },
  {
    "id": "DB05",
    "expected": "Idempotency",
    "owner": "R1"
  },
  {
    "id": "DB06",
    "expected": "CAS revision",
    "owner": "R1"
  },
  {
    "id": "DB07",
    "expected": "Tenant and service isolation",
    "owner": "R1"
  },
  {
    "id": "DB08",
    "expected": "Immutable baseline",
    "owner": "R4"
  },
  {
    "id": "DB09",
    "expected": "Restart recovery",
    "owner": "R1"
  },
  {
    "id": "DB10",
    "expected": "Shared driver contract suite",
    "owner": "R1"
  },
  {
    "id": "DB11",
    "expected": "Migration history preserved",
    "owner": "R1"
  },
  {
    "id": "DB12",
    "expected": "DSH session correlation/recovery",
    "owner": "R3"
  },
  {
    "id": "DB13",
    "expected": "Failure never success",
    "owner": "R1"
  },
  {
    "id": "DB14",
    "expected": "Idempotent event consumption",
    "owner": "R5"
  },
  {
    "id": "G01",
    "expected": "Canonical specification available to every developer; exact bytes verified",
    "owner": "R0"
  },
  {
    "id": "G02",
    "expected": "Native System, Typert, Agent/Tool/Session, stop/resume and launcher qualification",
    "owner": "R0"
  },
  {
    "id": "G03",
    "expected": "One business authority; no process-local collaboration authority; both DB contracts",
    "owner": "R1"
  },
  {
    "id": "G04",
    "expected": "Versioned schema enforcement, typed artifacts, stable error contract",
    "owner": "R1"
  },
  {
    "id": "G05",
    "expected": "Trusted project/actor/delegation scope and explicit assignment",
    "owner": "R1"
  },
  {
    "id": "G06",
    "expected": "AI chooses investigation strategy; fixed keyword/search path is prototype only",
    "owner": "R2"
  },
  {
    "id": "G07",
    "expected": "Typed professional tools and independent verification; candidates distinct from evidence",
    "owner": "R2"
  },
  {
    "id": "G08",
    "expected": "Durable human wait/decision, no implicit signature",
    "owner": "R3"
  },
  {
    "id": "G09",
    "expected": "Formal agreement, delivery dependencies and work packages",
    "owner": "R4"
  },
  {
    "id": "G10",
    "expected": "Independent consumption and localized invalidation",
    "owner": "R5"
  },
  {
    "id": "G11",
    "expected": "Accessible user operation path and business acceptance, measured proxy cost",
    "owner": "R1"
  },
  {
    "id": "G12",
    "expected": "Second structurally different case rejects renewal-specific overfit",
    "owner": "R5"
  }
];
export function validate(s,{archiveVerified=false}={}){
 const errors=[];
 if(s.version!==1||s.baseline?.sha256!==archiveHash)errors.push('SPEC_BASELINE_CHANGED');
 const ids=(s.requirements??[]).map(r=>r.id);
 if(ids.length!==requiredIds.length||new Set(ids).size!==ids.length||requiredIds.some(id=>!ids.includes(id)))errors.push('REQUIREMENT_INVENTORY_DRIFT');
 for(const row of inventory){
  const actual=(s.requirements??[]).find(r=>r.id===row.id);
  if(actual&&(actual.expected!==row.expected||actual.owner!==row.owner))errors.push('REQUIREMENT_CONTRACT_DRIFT:'+row.id);
 }
 const pkgs=s.packages??[];
 if(pkgs.map(p=>p.id).join(',')!=='R0,R1,R2,R3,R4,R5')errors.push('PACKAGE_INVENTORY_DRIFT');
 const validEvidence=e=>e&&typeof e==='object'&&/^[a-f0-9]{40}$/.test(e.sha??'')&&Number.isSafeInteger(e.run)&&e.run>0&&typeof e.locator==='string'&&e.locator.trim().length>0;
 const accepted=p=>p?.status==='ACCEPTED';
 const ex=s.baseline?.exception;
 const waived=r=>r?.id==='G01'&&r.owner==='R0'&&r.status==='WAIVED'&&ex?.id==='G01'&&ex.authorization==='1bea1a46d9c7178097b9df2d2cc97f613c1ccbcc'&&ex.scope==='ARCHIVE_IMPORT_ONLY'&&s.baseline.availability==='MISSING_FROM_REPOSITORY'&&Array.isArray(r.evidence)&&r.evidence.length===0;
 const qualified=r=>r.status==='ACCEPTED'||waived(r);
 if(ex&&!waived((s.requirements??[]).find(r=>r.id==='G01')))errors.push('INVALID_ARCHIVE_EXCEPTION');
 for(const r of s.requirements??[]){
  if(!pkgs.some(p=>p.id===r.owner)||typeof r.expected!=='string'||!r.expected.trim())errors.push('INVALID_REQUIREMENT:'+r.id);
  if(!['UNACCEPTED','IN_PROGRESS','BLOCKED','ACCEPTED'].includes(r.status)&&!waived(r))errors.push('INVALID_STATUS:'+r.id);
  if(r.status==='ACCEPTED'){
   const kinds=['test','product','conformance'];
   const proofs=kinds.map(k=>r.evidence?.find(e=>e.kind===k&&validEvidence(e)));
   if(proofs.some(e=>!e))errors.push('MISSING_REQUIREMENT_EVIDENCE:'+r.id);
   else{
    if(new Set(proofs.map(e=>e.sha)).size!==1)errors.push('MIXED_EVIDENCE_REVISIONS:'+r.id);
    if(new Set(proofs.map(e=>e.locator)).size!==3)errors.push('UNDISTINGUISHED_EVIDENCE:'+r.id);
   }
  }
 }
 for(let i=0;i<pkgs.length;i++){
  const p=pkgs[i], expected=i?['R'+(i-1)]:[];
  if(JSON.stringify(p.dependsOn)!==JSON.stringify(expected))errors.push('DEPENDENCY_DRIFT:'+p.id);
  if(!['TODO','IN_PROGRESS','VERIFYING','BLOCKED','ACCEPTED','REWORK'].includes(p.status))errors.push('INVALID_PACKAGE_STATUS:'+p.id);
  if(p.status!=='TODO'&&i&&!accepted(pkgs[i-1]))errors.push('PREMATURE_PACKAGE:'+p.id);
  if(accepted(p)){
   const proofs=['test','product','conformance'].map(k=>p.acceptance?.[k]);
   if(!proofs.every(validEvidence)||(s.requirements??[]).some(r=>r.owner===p.id&&!qualified(r)))errors.push('INCOMPLETE_ACCEPTANCE:'+p.id);
   else{
    if(new Set(proofs.map(e=>e.sha)).size!==1)errors.push('MIXED_PACKAGE_REVISIONS:'+p.id);
    if(new Set(proofs.map(e=>e.locator)).size!==3)errors.push('UNDISTINGUISHED_PACKAGE_EVIDENCE:'+p.id);
    for(const r of s.requirements.filter(r=>r.owner===p.id&&!waived(r))){
     if(!['test','product','conformance'].every(k=>r.evidence?.some(e=>e.kind===k&&validEvidence(e)&&e.sha===proofs[0].sha)))errors.push('PACKAGE_REQUIREMENT_REVISION_MISMATCH:'+r.id);
    }
   }
  }
 }
 if(!['FROZEN','ACTIVE','COMPLETE'].includes(s.state))errors.push('INVALID_STATE');
 if(s.state==='FROZEN'&&(s.active!=='R0'||pkgs.slice(1).some(p=>p.status!=='TODO')))errors.push('FREEZE_VIOLATION');
 if(s.baseline?.availability==='VERIFIED_IN_REPOSITORY'&&!archiveVerified)errors.push('FALSE_ARCHIVE_AVAILABILITY');
 if(s.state!=='FROZEN'&&((!archiveVerified&&!waived((s.requirements??[]).find(r=>r.id==='G01')))||!accepted(pkgs[0])))errors.push('UNFREEZE_WITHOUT_BASELINE');
 if(s.state==='COMPLETE'&&pkgs.some(p=>!accepted(p)))errors.push('FALSE_COMPLETION');
 return errors;
}

const traceInventory=[{"key":"#/$defs/VersionedRef","owner":"R1"},{"key":"#/$defs/AttributedValue","owner":"R1"},{"key":"#/$defs/Demand","owner":"R1"},{"key":"#/$defs/SourceMaterial","owner":"R1"},{"key":"#/$defs/BusinessIntent","owner":"R1"},{"key":"#/$defs/SourceBinding","owner":"R2"},{"key":"#/$defs/SemanticSpecification","owner":"R2"},{"key":"#/$defs/CapabilityAssessment","owner":"R2"},{"key":"#/$defs/Claim","owner":"R2"},{"key":"#/$defs/Evidence","owner":"R2"},{"key":"#/$defs/CapabilityGap","owner":"R2"},{"key":"#/$defs/Issue","owner":"R3"},{"key":"#/$defs/Decision","owner":"R3"},{"key":"#/$defs/CollaborationRequest","owner":"R3"},{"key":"#/$defs/Obligation","owner":"R4"},{"key":"#/$defs/SolutionProposal","owner":"R4"},{"key":"#/$defs/VerificationObligation","owner":"R4"},{"key":"#/$defs/Agreement","owner":"R4"},{"key":"#/$defs/DevelopmentInputPackage","owner":"R4"},{"key":"#/$defs/ConsumptionRequirement","owner":"R4"},{"key":"#/$defs/DATASETSpecification","owner":"R4"},{"key":"#/$defs/METRICSpecification","owner":"R4"},{"key":"#/$defs/APISpecification","owner":"R4"},{"key":"#/$defs/PUSH_SERVICESpecification","owner":"R4"},{"key":"#/$defs/BI_DASHBOARDSpecification","owner":"R4"},{"key":"#/$defs/APPLICATION_FEATURESpecification","owner":"R4"},{"key":"#/$defs/DATA_EXPORTSpecification","owner":"R4"},{"key":"#/$defs/AGENT_CAPABILITYSpecification","owner":"R4"},{"key":"#/$defs/DeliverySpecification","owner":"R4"},{"key":"#/$defs/DeliveryComponent","owner":"R4"},{"key":"#/$defs/VerificationResult","owner":"R5"},{"key":"Demand:DRAFT:ANALYZING","owner":"R1"},{"key":"Demand:DRAFT:CANCELLED","owner":"R1"},{"key":"Demand:ANALYZING:READY_FOR_REVIEW","owner":"R1"},{"key":"Demand:ANALYZING:CANCELLED","owner":"R1"},{"key":"Demand:READY_FOR_REVIEW:ANALYZING","owner":"R1"},{"key":"Demand:READY_FOR_REVIEW:BASELINED","owner":"R4"},{"key":"Demand:READY_FOR_REVIEW:CANCELLED","owner":"R1"},{"key":"Demand:BASELINED:HANDED_OFF","owner":"R4"},{"key":"Demand:BASELINED:FULFILLED","owner":"R5"},{"key":"Demand:HANDED_OFF:FULFILLED","owner":"R5"},{"key":"Demand:FULFILLED:CLOSED","owner":"R5"},{"key":"Issue:OPEN:INVESTIGATING","owner":"R3"},{"key":"Issue:OPEN:DEFERRED","owner":"R3"},{"key":"Issue:OPEN:NOT_APPLICABLE","owner":"R3"},{"key":"Issue:INVESTIGATING:WAITING_DECISION","owner":"R3"},{"key":"Issue:INVESTIGATING:VERIFYING","owner":"R3"},{"key":"Issue:INVESTIGATING:DEFERRED","owner":"R3"},{"key":"Issue:WAITING_DECISION:INVESTIGATING","owner":"R3"},{"key":"Issue:WAITING_DECISION:VERIFYING","owner":"R3"},{"key":"Issue:VERIFYING:RESOLVED","owner":"R3"},{"key":"Issue:VERIFYING:INVESTIGATING","owner":"R3"},{"key":"Issue:RESOLVED:OPEN","owner":"R3"},{"key":"Issue:DEFERRED:INVESTIGATING","owner":"R3"}];
export function validateTrace(trace,state){
 const errors=[];
 if(trace.source?.archiveSha256!==archiveHash||trace.source?.schema!=='domain.schema.json'||trace.source?.transitions!=='transitions.json')errors.push('TRACE_SOURCE_DRIFT');
 const rows=[...(trace.definitions??[]).map(r=>({...r,key:r.pointer})),...(trace.transitions??[]).map(r=>({...r,key:[r.kind,r.from,r.to].join(':')}))];
 if(rows.length!==traceInventory.length||new Set(rows.map(r=>r.key)).size!==rows.length)errors.push('TRACE_INVENTORY_DRIFT');
 for(const expected of traceInventory){
  const row=rows.find(r=>r.key===expected.key);
  if(!row||row.owner!==expected.owner)errors.push('TRACE_CONTRACT_DRIFT:'+expected.key);
  else if(row.status!=='UNACCEPTED')errors.push('TRACE_ACCEPTANCE_NOT_QUALIFIED:'+expected.key);
  if(row){
   const links=row.requirements;
   if(!Array.isArray(links)||!links.length||new Set(links).size!==links.length||links.some(id=>!requiredIds.includes(id)))errors.push('TRACE_INVALID_REQUIREMENT_LINK:'+expected.key);
   else if(!links.some(id=>inventory.some(r=>r.id===id&&r.owner===row.owner)))errors.push('TRACE_MISSING_OWNER_LINK:'+expected.key);
  }
 }
 const clauses=[{"id":"C01","heading":"持久化与事务","paragraph":1},{"id":"C02","heading":"持久化与事务","paragraph":2},{"id":"C03","heading":"接口与权限","paragraph":1},{"id":"C04","heading":"接口与权限","paragraph":2},{"id":"C05","heading":"DSH 适配任务","paragraph":1},{"id":"C06","heading":"事件","paragraph":1},{"id":"C07","heading":"开发顺序","paragraph":1},{"id":"C08","heading":"验收用例（除参考测试外均待执行）","paragraph":1},{"id":"C09","heading":"V1.1 增量（优先于前文冲突规则）","paragraph":1},{"id":"C10","heading":"V1.1 增量（优先于前文冲突规则）","paragraph":2},{"id":"C11","heading":"V1.1 增量（优先于前文冲突规则）","paragraph":3}];
 const actual=trace.clauses??[];
 if(trace.source?.implementation!=='implementation.md'||actual.length!==clauses.length||new Set(actual.map(r=>r.id)).size!==actual.length)errors.push('CLAUSE_INVENTORY_DRIFT');
 for(const c of clauses){const r=actual.find(x=>x.id===c.id);if(!r||r.heading!==c.heading||r.paragraph!==c.paragraph||r.status!=='UNACCEPTED')errors.push('CLAUSE_CONTRACT_DRIFT:'+c.id);else if(!Array.isArray(r.requirements)||!r.requirements.length||new Set(r.requirements).size!==r.requirements.length||r.requirements.some(id=>!requiredIds.includes(id)))errors.push('CLAUSE_INVALID_LINK:'+c.id);}
 // Development release requires qualified R0 evidence; trace rows remain unaccepted until separately verified.
 if(state.state!=='FROZEN'&&(state.reviewPolicy?.development!=='ENGINEERING_REVIEW_WITH_INDEPENDENT_EXPECTATIONS'||state.reviewPolicy?.formalRelease!=='INDEPENDENT_HUMAN_SIGNATURE_REQUIRED'||state.packages?.[0]?.status!=='ACCEPTED'||validate(state,{archiveVerified:state.baseline?.availability==='VERIFIED_IN_REPOSITORY'}).length))errors.push('TRACE_RELEASE_NOT_QUALIFIED');
 return errors;
}

export function checkRepository(){
 const s=JSON.parse(readFileSync(resolve(dir,'DELIVERY-STATE.json'),'utf8'));
 const archive=resolve(root,'workbench/requirements/spec/v1.1/requirement-spec-v11.zip');
 const archiveVerified=existsSync(archive)&&createHash('sha256').update(readFileSync(archive)).digest('hex')===archiveHash;
 const errors=validate(s,{archiveVerified});
 const trace=JSON.parse(readFileSync(resolve(dir,'SPEC-TRACE.json'),'utf8'));
 errors.push(...validateTrace(trace,s));
 if(existsSync(archive)&&!archiveVerified)errors.push('ARCHIVE_HASH_MISMATCH');
 console.log(JSON.stringify({state:s.state,active:s.active,archiveVerified,requirements:s.requirements.length,waived:s.requirements.filter(r=>r.status==='WAIVED').length,accepted:s.requirements.filter(r=>r.status==='ACCEPTED').length,errors}));
 if(errors.length)process.exitCode=1;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))checkRepository();
