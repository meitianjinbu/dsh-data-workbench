// Draft verification policy: exact source/version/method matching.
// This is not a complete domain Obligation schema or authorization engine.
const text=x=>typeof x==='string'&&x.trim().length>0
export function checkEvidenceObligations({obligations,evidence,intentRevision}){
 if(!Array.isArray(obligations)||!obligations.length||!Array.isArray(evidence)||!Number.isSafeInteger(intentRevision)||intentRevision<1)throw Error('INVALID_OBLIGATIONS')
 const ids=new Set()
 const results=obligations.map(o=>{
  if(!text(o?.id)||ids.has(o.id)||!text(o.sourceId)||!text(o.method)||(o.rule!==undefined&&!text(o.rule))||!Number.isSafeInteger(o.sourceRevision)||o.sourceRevision<1)throw Error('INVALID_OBLIGATION')
  ids.add(o.id)
  const matches=evidence.filter(e=>e.intentRevision===intentRevision&&e.sourceId===o.sourceId&&e.revision===o.sourceRevision&&e.method===o.method&&(o.rule===undefined||e.rule===o.rule)&&e.assurance==='INDEPENDENT_CHECK'&&text(e.evidenceId)&&text(e.contentHash))
  const negative=matches.filter(e=>e.outcome==='FAIL')
  const positive=matches.filter(e=>e.outcome==='PASS')
  return {obligationId:o.id,status:negative.length?'CONFLICT':positive.length?'MATCHED':'MISSING',evidenceIds:[...new Set(matches.map(e=>e.evidenceId))].sort()}
 })
 return {results,allMatched:results.every(r=>r.status==='MATCHED'),authorized:false}
}
