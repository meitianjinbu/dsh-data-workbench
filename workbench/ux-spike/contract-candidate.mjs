// Local review state only; never authorizes persistence or publication.
const own=(x,k)=>Object.hasOwn(x,k);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const escape=k=>k.replaceAll('~','~0').replaceAll('/','~1');
export function structuralDiff(before,after,path=''){
 if(Object.is(before,after))return [];
 if((record(before)&&record(after))||(Array.isArray(before)&&Array.isArray(after))){
  const keys=[...new Set([...Object.keys(before),...Object.keys(after)])].sort();
  return keys.flatMap(k=>{
   const p=path+'/'+escape(k);
   if(!own(before,k))return [{path:p,kind:'add',after:structuredClone(after[k])}];
   if(!own(after,k))return [{path:p,kind:'remove',before:structuredClone(before[k])}];
   return structuralDiff(before[k],after[k],p);
  });
 }
 return [{path,kind:'replace',before:structuredClone(before),after:structuredClone(after)}];
}
export function createCandidate(base,next,scope){
 if(typeof scope!=='string'||!scope)throw Error('INVALID_SCOPE');
 if(base.kind!==next.kind||base.id!==next.id||base.version!==next.version||base.apiVersion!==next.apiVersion)throw Error('IDENTITY_CHANGE');
 return {scope,base:structuredClone(base),document:structuredClone(next),changes:structuralDiff(base,next),authorized:false};
}
export function acceptCandidate(candidate,current,scope){
 if(candidate.scope!==scope||structuralDiff(candidate.base,current).length)throw Error('STALE_CANDIDATE');
 const checked=createCandidate(current,candidate.document,scope);
 return {document:checked.document,previous:checked.base,authorized:false};
}
export function undoCandidate(accepted){return structuredClone(accepted.previous);}
