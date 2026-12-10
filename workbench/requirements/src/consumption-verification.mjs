// Independent acceptance of a consumption result; component success is not sufficient.
export function compareConsumption({expected,actual,keys,componentResults}) {
 if(!Array.isArray(expected)||!Array.isArray(actual)||!Array.isArray(keys)||!keys.length||!keys.every(k=>typeof k==='string'&&k.trim())||new Set(keys).size!==keys.length||!Array.isArray(componentResults))throw Error('INVALID_VERIFICATION_INPUT')
 const index=rows=>{const map=new Map();for(const row of rows){if(!row||typeof row!=='object'||!keys.every(k=>Object.hasOwn(row,k)&&['string','number','boolean'].includes(typeof row[k])&&(typeof row[k]!=='number'||Number.isFinite(row[k]))))throw Error('INVALID_ROW_KEY');const key=JSON.stringify(keys.map(k=>row[k]));if(map.has(key))throw Error('DUPLICATE_ROW_KEY');map.set(key,row)}return map}
 const a=index(expected),b=index(actual),counterexamples=[]
 for(const [key,row] of a){if(!b.has(key)){counterexamples.push({key,kind:'MISSING_ROW'});continue}const other=b.get(key);for(const field of new Set([...Object.keys(row),...Object.keys(other)])){if(!Object.hasOwn(row,field)||!Object.hasOwn(other,field)||!Object.is(row[field],other[field]))counterexamples.push({key,field,kind:'VALUE_MISMATCH'})}}
 for(const key of b.keys())if(!a.has(key))counterexamples.push({key,kind:'UNEXPECTED_ROW'})
 return {consumptionStatus:counterexamples.length?'FAIL':'PASS',componentStatus:componentResults.length&&componentResults.every(x=>x?.status==='PASS')?'PASS':'NOT_PASSED',counterexamples,authorized:false}
}
