const text=x=>typeof x==='string'&&x.trim().length>0
// A failed alternative is preserved. A contradictory result for the selected rule
// cannot be disposed of by substituting an unrelated passing observation.
export function checkCounterevidenceReview({evidence,intentRevision,obligations,dispositions=[]}){
 const invalid={allAddressed:false}
 if(!Array.isArray(evidence)||!Array.isArray(dispositions)||!Array.isArray(obligations))return invalid
 const current=evidence.filter(e=>e.intentRevision===intentRevision)
 const negative=current.filter(e=>e.outcome==='FAIL')
 const byId=new Map(current.map(e=>[e.evidenceId,e]))
 if(byId.size!==current.length||dispositions.length!==negative.length)return invalid
 const seen=new Set()
 for(const d of dispositions){
  if(!d||!text(d.reason)||seen.has(d.rejectedEvidenceId))return invalid
  const rejected=byId.get(d.rejectedEvidenceId),replacement=byId.get(d.replacementEvidenceId)
  if(!rejected||!replacement||rejected.outcome!=='FAIL'||replacement.outcome!=='PASS'||
    rejected.assurance!=='INDEPENDENT_CHECK'||replacement.assurance!=='INDEPENDENT_CHECK'||
    !text(rejected.contentHash)||!text(replacement.contentHash)||
    d.rejectedEvidenceHash!==rejected.contentHash||d.replacementEvidenceHash!==replacement.contentHash||
    !text(rejected.rule)||!text(replacement.rule)||rejected.rule===replacement.rule||
    rejected.sourceId!==replacement.sourceId||rejected.revision!==replacement.revision)return invalid
  if(obligations.some(o=>o.sourceId===rejected.sourceId&&o.sourceRevision===rejected.revision&&o.method===rejected.method&&(o.rule===undefined||o.rule===rejected.rule)))return invalid
  if(!obligations.some(o=>o.sourceId===replacement.sourceId&&o.sourceRevision===replacement.revision&&o.method===replacement.method&&o.rule===replacement.rule))return invalid
  seen.add(d.rejectedEvidenceId)
 }
 return {allAddressed:negative.every(e=>seen.has(e.evidenceId))}
}
