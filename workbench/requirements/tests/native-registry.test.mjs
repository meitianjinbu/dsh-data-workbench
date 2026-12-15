import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSqliteDemandStore} from '../src/sqlite-commands.mjs';
const {fixtures}=JSON.parse(readFileSync(new URL('./fixtures/contract-lifecycle-oracles.json',import.meta.url),'utf8'));
const owner={tenantId:'a',actorId:'owner',roles:['DATA_OWNER'],domainIds:['sales'],projectIds:['p1']};
const otherProject={...owner,projectIds:['p2']};
const product={...fixtures.odps,domain:'sales'};
const contract={...fixtures.odcs,domain:'sales'};
const request=(document)=>({domainId:'sales',document});
test('N01 N02 native candidate versions are domain-owned, immutable, idempotent and independent of demand',()=>{
 const dir=mkdtempSync(join(tmpdir(),'native-registry-'));const path=join(dir,'db.sqlite');let store=createSqliteDemandStore(path);
 try{
  const first=store.registerNativeRevision(owner,request(product));
  assert.equal(first.authorized,false);assert.equal(first.status,'CANDIDATE');
  assert.deepEqual(store.registerNativeRevision(otherProject,request(product)),first);
  const ref=first.ref;
  assert.deepEqual(store.getNativeRevision(otherProject,ref),first);
  assert.throws(()=>store.registerNativeRevision(owner,request({...product,name:'Different content'})),e=>e.code==='NATIVE_VERSION_CONFLICT');
  const next=store.registerNativeRevision(owner,request({...product,version:'2.0.0'}));
  assert.notEqual(next.ref.contentHash,ref.contentHash);
  const c=store.registerNativeRevision(owner,request(contract));
  assert.equal(c.ref.kind,'DataContract');
  store.close();store=createSqliteDemandStore(path);
  assert.deepEqual(store.getNativeRevision(owner,ref),first);
  assert.deepEqual(store.getNativeRevision(owner,next.ref),next);
  assert.deepEqual(store.getNativeRevision(owner,c.ref),c);
 }finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
test('candidate registry denies model/BP writes, foreign domains and forged content references',()=>{
 const store=createSqliteDemandStore(':memory:');
 try{
  assert.throws(()=>store.registerNativeRevision({...owner,roles:['DATA_BP']},request(product)),e=>e.code==='FORBIDDEN');
  assert.throws(()=>store.registerNativeRevision({...owner,domainIds:['finance']},request(product)),e=>e.code==='FORBIDDEN');
  assert.throws(()=>store.registerNativeRevision(owner,request({...product,domain:'finance'})),e=>e.code==='INVALID_NATIVE_DOCUMENT');
  assert.throws(()=>store.registerNativeRevision(owner,request({...product,tenant:'b'})),e=>e.code==='INVALID_NATIVE_DOCUMENT');
  const saved=store.registerNativeRevision(owner,{...request(product),authorized:true,status:'PUBLISHED'});
  assert.equal(saved.status,'CANDIDATE');assert.equal(saved.authorized,false);
  assert.throws(()=>store.getNativeRevision({...owner,tenantId:'b'},saved.ref),e=>e.code==='NOT_FOUND');
  assert.throws(()=>store.getNativeRevision(owner,{...saved.ref,contentHash:'0'.repeat(64)}),e=>e.code==='NATIVE_HASH_MISMATCH');
  assert.throws(()=>store.getNativeRevision({...owner,roles:['DATA_BP']},saved.ref),e=>e.code==='FORBIDDEN');
 }finally{store.close();}
});
