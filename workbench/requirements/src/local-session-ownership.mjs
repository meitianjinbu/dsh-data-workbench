import {DatabaseSync} from 'node:sqlite'
import {isAbsolute} from 'node:path'
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=256
const fail=code=>{throw Object.assign(Error(code),{code})}
/** Local host identity registry. Only a trusted caller that has observed the
 * live Agent and committed its demand binding may register. Separate SQLite
 * file, no mutation of DSH session storage. OS access to the file is trusted. */
export function createLocalSessionOwnership({path,principal}={}){
 if(!text(path)||!isAbsolute(path)||!principal?.roles?.includes('DATA_BP')||!text(principal.tenantId)||!text(principal.actorId)||!Array.isArray(principal.projectIds))fail('INVALID_SESSION_OWNERSHIP')
 const p=structuredClone(principal)
 function use(fn){
  const db=new DatabaseSync(path)
  try{
   db.exec('PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS local_session_owner(session_id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,actor_id TEXT NOT NULL,project_id TEXT NOT NULL,demand_id TEXT NOT NULL,UNIQUE(tenant_id,demand_id))')
   return fn(db)
  }finally{db.close()}
 }
 const valid=b=>text(b?.sessionId)&&text(b.demandId)&&p.projectIds.includes(b.projectId)
 const matches=(row,b)=>row?.tenant_id===p.tenantId&&row.actor_id===p.actorId&&row.project_id===b.projectId&&row.demand_id===b.demandId&&row.session_id===b.sessionId
 return Object.freeze({
  register(binding){
   if(!valid(binding))fail('FORBIDDEN')
   return use(db=>{
    db.exec('BEGIN IMMEDIATE')
    try{
     const row=db.prepare('SELECT * FROM local_session_owner WHERE session_id=? OR (tenant_id=? AND demand_id=?)').get(binding.sessionId,p.tenantId,binding.demandId)
     if(row&&!matches(row,binding))fail('SESSION_BINDING_CONFLICT')
     if(!row)db.prepare('INSERT INTO local_session_owner VALUES(?,?,?,?,?)').run(binding.sessionId,p.tenantId,p.actorId,binding.projectId,binding.demandId)
     db.exec('COMMIT')
    }catch(error){db.exec('ROLLBACK');throw error}
   })
  },
  authorize({binding,event,signal}){
   signal?.throwIfAborted()
   if(!valid(binding)||event?.sessionId!==binding.sessionId||event.demandId!==binding.demandId)return false
   return use(db=>matches(db.prepare('SELECT * FROM local_session_owner WHERE session_id=?').get(binding.sessionId),binding))
  }
 })
}
