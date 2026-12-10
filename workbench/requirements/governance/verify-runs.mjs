import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
export async function verifyRuns(state,loadRun){
 const errors=[], cache=new Map();
 const proofs=[...state.requirements.filter(r=>r.status==='ACCEPTED').flatMap(r=>r.evidence??[]),...state.packages.filter(p=>p.status==='ACCEPTED').flatMap(p=>Object.values(p.acceptance??{}))];
 for(const e of proofs){
  if(!e||!Number.isSafeInteger(e.run)||e.run<=0){errors.push('INVALID_RUN_REFERENCE');continue;}
  try{
   if(!cache.has(e.run))cache.set(e.run,Promise.resolve().then(()=>loadRun(e.run)));
   const r=await cache.get(e.run);
   if(r.id!==e.run||r.head_sha!==e.sha||r.status!=='completed'||r.conclusion!=='success'||r.path!=='.github/workflows/workbench-requirements-p0.yml')errors.push('UNVERIFIED_RUN:'+e.run);
  }catch{errors.push('RUN_LOOKUP_FAILED:'+e.run);}
 }
 return [...new Set(errors)];
}
async function main(){
 const state=JSON.parse(readFileSync(new URL('../DELIVERY-STATE.json',import.meta.url),'utf8'));
 const errors=await verifyRuns(state,async id=>{
  const {GITHUB_TOKEN,GITHUB_REPOSITORY,GITHUB_API_URL}=process.env;
  if(!GITHUB_TOKEN||!GITHUB_REPOSITORY||!GITHUB_API_URL)throw Error('CI identity missing');
  const r=await fetch(GITHUB_API_URL+'/repos/'+GITHUB_REPOSITORY+'/actions/runs/'+id,{headers:{Authorization:'Bearer '+GITHUB_TOKEN,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('run lookup failed');
  return r.json();
 });
 console.log(JSON.stringify({runVerificationErrors:errors}));
 if(errors.length)process.exitCode=1;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
