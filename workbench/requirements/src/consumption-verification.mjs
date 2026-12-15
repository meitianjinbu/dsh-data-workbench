// Independent acceptance of a consumption result; component success is not sufficient.
export function compareConsumption({expected,actual,keys,componentResults}) {
 if(!Array.isArray(expected)||!Array.isArray(actual)||!Array.isArray(keys)||!keys.length||!keys.every(k=>typeof k==='string'&&k.trim())||new Set(keys).size!==keys.length||!Array.isArray(componentResults))throw Error('INVALID_VERIFICATION_INPUT')
 const index=rows=>{const map=new Map();for(const row of rows){if(!row||typeof row!=='object'||!keys.every(k=>Object.hasOwn(row,k)&&['string','number','boolean'].includes(typeof row[k])&&(typeof row[k]!=='number'||Number.isFinite(row[k]))))throw Error('INVALID_ROW_KEY');const key=JSON.stringify(keys.map(k=>row[k]));if(map.has(key))throw Error('DUPLICATE_ROW_KEY');map.set(key,row)}return map}
 const a=index(expected),b=index(actual),counterexamples=[]
 for(const [key,row] of a){if(!b.has(key)){counterexamples.push({key,kind:'MISSING_ROW'});continue}const other=b.get(key);for(const field of new Set([...Object.keys(row),...Object.keys(other)])){if(!Object.hasOwn(row,field)||!Object.hasOwn(other,field)||!Object.is(row[field],other[field]))counterexamples.push({key,field,kind:'VALUE_MISMATCH'})}}
 for(const key of b.keys())if(!a.has(key))counterexamples.push({key,kind:'UNEXPECTED_ROW'})
 return {consumptionStatus:counterexamples.length?'FAIL':'PASS',componentStatus:componentResults.length&&componentResults.every(x=>x?.status==='PASS')?'PASS':'NOT_PASSED',counterexamples,authorized:false}
}

const text=x=>typeof x==='string'&&x.trim().length>0
const invalid=()=>{throw Error('INVALID_VERIFICATION_INPUT')}
/** Formal agreements require one independently supplied result per declared
 * consumption. Component links come from the immutable agreement, not the verifier.
 * Legacy agreements retain their existing single-result contract. */
export function compareAgreementConsumption(baseline,proof){
 const componentResults=proof.componentResults
 if(!baseline.formalAgreement)return compareConsumption({expected:proof.expected,actual:proof.actual,keys:proof.keys,componentResults})
 const requirements=baseline.formalAgreement.consumptionRequirements
 const scenarios=proof.scenarios
 if(!Array.isArray(requirements)||!requirements.length||!Array.isArray(scenarios)||scenarios.length!==requirements.length||new Set(scenarios.map(s=>s?.consumptionId)).size!==scenarios.length)invalid()
 const scenarioResults=[],counterexamples=[]
 for(const requirement of requirements){
  const s=scenarios.find(x=>x?.consumptionId===requirement.id)
  if(!s||!text(s.evidenceRef)||!Array.isArray(s.expected)||!Array.isArray(s.actual)||(!s.expected.length&&!text(s.emptyExpectationEvidenceRef)))invalid()
  if(s.expected.length>20000||s.actual.length>20000)invalid()
  const candidateComponentIds=baseline.components.filter(c=>c.consumptionRefs?.includes(requirement.id)).map(c=>c.id)
  if(!candidateComponentIds.length)invalid()
  const comparison=compareConsumption({expected:s.expected,actual:s.actual,keys:s.keys,componentResults})
  scenarioResults.push({consumptionId:requirement.id,status:comparison.consumptionStatus,evidenceRef:s.evidenceRef,candidateComponentIds,...(s.emptyExpectationEvidenceRef?{emptyExpectationEvidenceRef:s.emptyExpectationEvidenceRef}:{})})
  counterexamples.push(...comparison.counterexamples.map(x=>({...x,consumptionId:requirement.id})))
 }
 return {consumptionStatus:scenarioResults.some(s=>s.status==='FAIL')?'FAIL':'PASS',componentStatus:componentResults.length&&componentResults.every(x=>x.status==='PASS')?'PASS':'NOT_PASSED',scenarioResults,counterexamples,authorized:false}
}
/** Every failed consumption needs at least one implicated component. This is
 * a coverage check, not a root-cause claim; the independent assessor still decides. */
export function validateConsumptionImpact(verification,ids){
 for(const scenario of verification.scenarioResults??[]){
  if(scenario.status==='FAIL'&&!scenario.candidateComponentIds.some(id=>ids.includes(id)))throw Error('INVALID_IMPACT')
 }
}
