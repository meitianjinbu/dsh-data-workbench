import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createLocalSessionOwnership} from '../src/local-session-ownership.mjs'
const principal={tenantId:'t',actorId:'bp',projectIds:['p'],roles:['DATA_BP']}
const binding={demandId:'d',projectId:'p',sessionId:'session-1'}
const event={demandId:'d',sessionId:'session-1'}
test('persisted ownership survives restart but never adopts an unregistered or differently bound session',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ownership-'))
 try{
  const path=join(dir,'owners.json')
  const a=createLocalSessionOwnership({path,principal})
  assert.equal(a.authorize({binding,event}),false)
  a.register(binding)
  const b=createLocalSessionOwnership({path,principal})
  assert.equal(b.authorize({binding,event}),true)
  assert.equal(b.authorize({binding:{...binding,projectId:'other'},event}),false)
  assert.equal(b.authorize({binding:{...binding,demandId:'other'},event:{...event,demandId:'other'}}),false)
  assert.throws(()=>b.register({...binding,demandId:'other'}),/SESSION_BINDING_CONFLICT/)
  assert.equal(createLocalSessionOwnership({path,principal:{...principal,actorId:'other'}}).authorize({binding,event}),false)
 }finally{rmSync(dir,{recursive:true,force:true})}
})
