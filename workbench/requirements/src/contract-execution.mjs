import {validateStandardInstance} from './standard-validation.mjs'
import {nativeDocumentHash} from './native-contracts.mjs'
const text=x=>typeof x==='string'&&x.trim().length>0
const number=x=>typeof x==='number'&&Number.isFinite(x)
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const ops=['mustBe','mustNotBe','mustBeGreaterThan','mustBeGreaterOrEqualTo','mustBeLessThan','mustBeLessOrEqualTo','mustBeBetween','mustNotBeBetween']
const arr=x=>Array.isArray(x)?x:[]
const fail=code=>{throw Error(code)}
function sourceValid(s){return s&&Object.keys(s).length===3&&text(s.id)&&text(s.version)&&hash(s.contentHash)}
function thresholdValid(op,v){return ['mustBeBetween','mustNotBeBetween'].includes(op)?Array.isArray(v)&&v.length===2&&v.every(number)&&v[0]<=v[1]:number(v)}
function compare(op,a,b){
 switch(op){
 case 'mustBe':return a===b
 case 'mustNotBe':return a!==b
 case 'mustBeGreaterThan':return a>b
 case 'mustBeGreaterOrEqualTo':return a>=b
 case 'mustBeLessThan':return a<b
 case 'mustBeLessOrEqualTo':return a<=b
 case 'mustBeBetween':return a>=b[0]&&a<=b[1]
 case 'mustNotBeBetween':return a<b[0]||a>b[1]
 default:fail('UNSUPPORTED_THRESHOLD')
 }
}
// SQL is opaque to this compiler. Only a trusted data-plane adapter may execute it,
// using read-only scoped credentials, resource limits and immutable source snapshots.
// Never pass SQL from a model or contract directly to a privileged connection.
export function compileContractQuality(contract,sourceRef){
 if(!validateStandardInstance('ODCS',contract).valid||!sourceValid(sourceRef))fail('INVALID_CONTRACT_EXECUTION_INPUT')
 const rules=[]
 function add(list,path){
  for(const [i,q] of arr(list).entries()){
   const comparisons=ops.filter(k=>Object.hasOwn(q,k)&&q[k]!==null)
   if(q.type!=='sql'||!text(q.query)||q.query.length>32768||comparisons.length!==1||!thresholdValid(comparisons[0],q[comparisons[0]]))fail('UNSUPPORTED_QUALITY_RULE')
   const rule={path:path+'['+i+']',query:q.query,operator:comparisons[0],threshold:q[comparisons[0]]}
   rules.push({...rule,ruleHash:nativeDocumentHash(rule)})
  }
 }
 // Include every declared rule, including property-level and nested-property rules.
 // No silent filtering of unsupported or deprecated obligations in this MVP.
 function props(items,path){
  for(const [i,p] of arr(items).entries()){
   const at=path+'['+i+']'
   add(p.quality,at+'.quality')
   props(p.properties,at+'.properties')
   if(p.items)props([p.items],at+'.items')
  }
 }
 add(contract.quality,'quality')
 for(const [i,o] of arr(contract.schema).entries()){
  add(o.quality,'schema['+i+'].quality')
  props(o.properties,'schema['+i+'].properties')
 }
 if(!rules.length||rules.length>256)fail('INVALID_QUALITY_RULE_COUNT')
 const subject={version:1,contractId:contract.id,contractVersion:contract.version,contractHash:nativeDocumentHash(contract),sourceRef:structuredClone(sourceRef),rules}
 return {...subject,planHash:nativeDocumentHash(subject)}
}
export async function executeContractQuality(plan,adapter,{signal}={}){
 if(typeof adapter!=='function')fail('CAPABILITY_UNAVAILABLE')
 const pinned=structuredClone(plan)
 const {planHash,...subject}=pinned
 if(pinned.version!==1||!sourceValid(pinned.sourceRef)||!hash(pinned.contractHash)||!Array.isArray(pinned.rules)||!pinned.rules.length||pinned.rules.length>256||nativeDocumentHash(subject)!==planHash)fail('INVALID_EXECUTION_PLAN')
 const results=[]
 for(const rule of pinned.rules){
  signal?.throwIfAborted()
  const {ruleHash,...body}=rule
  if(nativeDocumentHash(body)!==ruleHash||!ops.includes(rule.operator)||!thresholdValid(rule.operator,rule.threshold)||!text(rule.query))fail('INVALID_EXECUTION_RULE')
  try{
   const response=await adapter(structuredClone({rule,sourceRef:pinned.sourceRef,contractHash:pinned.contractHash,planHash}),signal)
   signal?.throwIfAborted()
   if(response?.ruleHash!==ruleHash||!sourceValid(response.sourceRef)||nativeDocumentHash(response.sourceRef)!==nativeDocumentHash(pinned.sourceRef)||!number(response.value)||!text(response.executionRef))fail('INVALID_EXECUTION_RESPONSE')
   results.push({ruleHash,path:rule.path,operator:rule.operator,threshold:rule.threshold,actual:response.value,executionRef:response.executionRef,status:compare(rule.operator,response.value,rule.threshold)?'PASS':'FAIL'})
  }catch(error){
   signal?.throwIfAborted()
   results.push({ruleHash,path:rule.path,status:'ERROR',errorCode:'RULE_EXECUTION_FAILED'})
  }
 }
 const status=results.some(r=>r.status==='ERROR')?'ERROR':results.some(r=>r.status==='FAIL')?'FAIL':'PASS'
 const evidence={version:1,planHash,contractId:pinned.contractId,contractVersion:pinned.contractVersion,contractHash:pinned.contractHash,sourceRef:pinned.sourceRef,results,status,authorized:false}
 return {...evidence,evidenceHash:nativeDocumentHash(evidence)}
}

// Recheck persisted evidence against the exact compiled native rules. Never infer
// PASS from an adapter's status field, a subset of results or a caller's hash alone.
export function validateContractQualityEvidence(plan,evidence){
 if(!evidence||typeof evidence!=='object')fail('INVALID_QUALITY_EVIDENCE')
 const {evidenceHash,...body}=evidence
 if(nativeDocumentHash(body)!==evidenceHash||evidence.version!==1||evidence.authorized!==false||evidence.planHash!==plan.planHash||evidence.contractId!==plan.contractId||evidence.contractVersion!==plan.contractVersion||evidence.contractHash!==plan.contractHash||nativeDocumentHash(evidence.sourceRef)!==nativeDocumentHash(plan.sourceRef)||!Array.isArray(evidence.results)||evidence.results.length!==plan.rules.length)fail('INVALID_QUALITY_EVIDENCE')
 for(const [i,r] of evidence.results.entries()){
  const rule=plan.rules[i]
  if(r.ruleHash!==rule.ruleHash||r.path!==rule.path)fail('INVALID_QUALITY_EVIDENCE')
  if(r.status==='ERROR'){
   if(r.errorCode!=='RULE_EXECUTION_FAILED')fail('INVALID_QUALITY_EVIDENCE')
   continue
  }
  if(r.operator!==rule.operator||nativeDocumentHash(r.threshold)!==nativeDocumentHash(rule.threshold)||!number(r.actual)||!text(r.executionRef)||r.status!==(compare(rule.operator,r.actual,rule.threshold)?'PASS':'FAIL'))fail('INVALID_QUALITY_EVIDENCE')
 }
 const status=evidence.results.some(r=>r.status==='ERROR')?'ERROR':evidence.results.some(r=>r.status==='FAIL')?'FAIL':'PASS'
 if(evidence.status!==status)fail('INVALID_QUALITY_EVIDENCE')
 return status
}
