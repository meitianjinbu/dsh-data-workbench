import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const dir=fileURLToPath(new URL('..',import.meta.url));
const root=resolve(dir,'../..');
export const archiveHash='e35b64e033a561529d573e5af5212ed5a2af3e06aab29b6a0cf85a6dda6aa24b';
export const requiredIds=[...Array.from({length:27},(_,i)=>'T'+String(i+1).padStart(2,'0')),...Array.from({length:14},(_,i)=>'DB'+String(i+1).padStart(2,'0')),...Array.from({length:12},(_,i)=>'G'+String(i+1).padStart(2,'0'))];
export function validate(s,{archiveVerified=false}={}){
 const errors=[];
 if(s.version!==1||s.baseline?.sha256!==archiveHash)errors.push('SPEC_BASELINE_CHANGED');
 const ids=(s.requirements??[]).map(r=>r.id);
 if(ids.length!==requiredIds.length||new Set(ids).size!==ids.length||requiredIds.some(id=>!ids.includes(id)))errors.push('REQUIREMENT_INVENTORY_DRIFT');
 const pkgs=s.packages??[];
 if(pkgs.map(p=>p.id).join(',')!=='R0,R1,R2,R3,R4,R5')errors.push('PACKAGE_INVENTORY_DRIFT');
 const validEvidence=e=>e&&typeof e==='object'&&/^[a-f0-9]{40}$/.test(e.sha??'')&&Number.isSafeInteger(e.run)&&e.run>0&&typeof e.locator==='string'&&e.locator.trim().length>0;
 const accepted=p=>p?.status==='ACCEPTED';
 for(const r of s.requirements??[]){
  if(!pkgs.some(p=>p.id===r.owner)||typeof r.expected!=='string'||!r.expected.trim())errors.push('INVALID_REQUIREMENT:'+r.id);
  if(!['UNACCEPTED','IN_PROGRESS','BLOCKED','ACCEPTED'].includes(r.status))errors.push('INVALID_STATUS:'+r.id);
  if(r.status==='ACCEPTED'&&!['test','product','conformance'].every(k=>r.evidence?.some(e=>e.kind===k&&validEvidence(e))))errors.push('MISSING_REQUIREMENT_EVIDENCE:'+r.id);
 }
 for(let i=0;i<pkgs.length;i++){
  const p=pkgs[i], expected=i?['R'+(i-1)]:[];
  if(JSON.stringify(p.dependsOn)!==JSON.stringify(expected))errors.push('DEPENDENCY_DRIFT:'+p.id);
  if(!['TODO','IN_PROGRESS','VERIFYING','BLOCKED','ACCEPTED','REWORK'].includes(p.status))errors.push('INVALID_PACKAGE_STATUS:'+p.id);
  if(p.status!=='TODO'&&i&&!accepted(pkgs[i-1]))errors.push('PREMATURE_PACKAGE:'+p.id);
  if(accepted(p)&&(!['test','product','conformance'].every(k=>validEvidence(p.acceptance?.[k]))||(s.requirements??[]).some(r=>r.owner===p.id&&r.status!=='ACCEPTED')))errors.push('INCOMPLETE_ACCEPTANCE:'+p.id);
 }
 if(!['FROZEN','ACTIVE','COMPLETE'].includes(s.state))errors.push('INVALID_STATE');
 if(s.state==='FROZEN'&&(s.active!=='R0'||pkgs.slice(1).some(p=>p.status!=='TODO')))errors.push('FREEZE_VIOLATION');
 if(s.state!=='FROZEN'&&(!archiveVerified||!accepted(pkgs[0])))errors.push('UNFREEZE_WITHOUT_BASELINE');
 if(s.state==='COMPLETE'&&pkgs.some(p=>!accepted(p)))errors.push('FALSE_COMPLETION');
 return errors;
}
export function checkRepository(){
 const s=JSON.parse(readFileSync(resolve(dir,'DELIVERY-STATE.json'),'utf8'));
 const archive=resolve(root,'workbench/requirements/spec/v1.1/requirement-spec-v11.zip');
 const archiveVerified=existsSync(archive)&&createHash('sha256').update(readFileSync(archive)).digest('hex')===archiveHash;
 const errors=validate(s,{archiveVerified});
 if(existsSync(archive)&&!archiveVerified)errors.push('ARCHIVE_HASH_MISMATCH');
 console.log(JSON.stringify({state:s.state,active:s.active,archiveVerified,requirements:s.requirements.length,accepted:s.requirements.filter(r=>r.status==='ACCEPTED').length,errors}));
 if(errors.length)process.exitCode=1;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))checkRepository();
