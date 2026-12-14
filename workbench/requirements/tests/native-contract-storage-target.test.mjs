import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createSqliteDemandStore} from '../src/sqlite-commands.mjs';

const business={tenantId:'a',actorId:'requester',roles:['BUSINESS'],projectIds:['p-1']};
const bp={tenantId:'a',actorId:'bp',roles:['DATA_BP'],projectIds:['p-1']};
const fixture=JSON.parse(readFileSync(new URL('./fixtures/contract-lifecycle-oracles.json',import.meta.url),'utf8')).fixtures;
const components=JSON.parse(readFileSync(new URL('./fixtures/v11-delivery-scenarios.json',import.meta.url),'utf8')).cases;
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const digest=x=>createHash('sha256').update(canonical(x)).digest('hex');
// Proposed additive request/response envelope. Standard documents remain unmodified.
function aggregate(){
 const product=structuredClone(fixture.odps),contract=structuredClone(fixture.odcs);
 return {version:1,product,contracts:[contract],bindings:[{componentId:components[0].component.id,componentRevision:1,portId:'renewal-port',productId:product.id,productVersion:product.version,productHash:digest(product),contractId:contract.id,contractVersion:contract.version,contractHash:digest(contract)}]};
}
function setup(store){
 store.submit(business,{commandId:'c1',idempotencyKey:'c1',demandId:'d1',payload:{title:'Renewal',projectId:'p-1',intake:{message:'Monthly renewal',sourceRefs:[],attachments:[]}}});
 store.advance(bp,{commandId:'c2',idempotencyKey:'c2',demandId:'d1',expectedRevision:1,payload:{next:'ANALYZING'}});
 const intent=store.saveIntentDraft(bp,{demandId:'d1',expectedRevision:2,commandId:'i1',idempotencyKey:'i1',intent:{goal:'Renewal',consumptionRequirements:[{scenario:'Monthly renewal'}]}});
 return {demandId:'d1',expectedRevision:3,commandId:'a1',idempotencyKey:'a1',intentRevision:1,intentHash:intent.contentHash,components:[structuredClone(components[0].component)],nativeContracts:aggregate()};
}
function ready(store,r){
 const draft=store.saveAgreementDraft(bp,r);
 store.advance(bp,{demandId:'d1',expectedRevision:4,commandId:'review',idempotencyKey:'review',payload:{next:'READY_FOR_REVIEW'}});
 const review=store.prepareAgreementBaseline(bp,'d1',1);
 return {draft,command:{demandId:'d1',draftRevision:1,expectedRevision:5,subjectHash:review.subjectHash,commandId:'baseline',idempotencyKey:'baseline'}};
}
const permit=({principal,subjectHash})=>({actorId:principal.actorId,subjectHash,humanConfirmed:true,specificationValidated:true,sourcesCurrent:true,authorizationId:'fixture-baseline'});
test('CT05 CT14 CT15 native documents and full component fields survive confirmed baseline and reopen',()=>{
 const dir=mkdtempSync(join(tmpdir(),'native-contract-'));const path=join(dir,'db.sqlite');let store=createSqliteDemandStore(path);
 try{
  const r=setup(store),{draft,command}=ready(store,r);
  assert.deepEqual(draft.nativeContracts,r.nativeContracts);
  assert.deepEqual(draft.components,r.components);
  assert.throws(()=>store.baselineAgreement(bp,command,x=>({...permit(x),humanConfirmed:false})));
  const baseline=store.baselineAgreement(bp,command,permit);
  assert.deepEqual(baseline.nativeContracts,r.nativeContracts);
  assert.deepEqual(store.baselineAgreement(bp,command,permit),baseline);
  store.close();store=createSqliteDemandStore(path);
  assert.deepEqual(store.getAgreementBaseline(bp,'d1'),baseline);
  assert.deepEqual(store.getAgreementDraft(bp,'d1',1),draft);
  assert.throws(()=>store.getAgreementBaseline({...bp,tenantId:'b'},'d1'));
 }finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
test('CT03 CT13 CT18 native aggregate invalid reference or version cannot mutate draft state',()=>{
 const store=createSqliteDemandStore(':memory:');
 try{
  const r=setup(store);
  const bad=[
   x=>{delete x.contracts[0].id},
   x=>{x.product.apiVersion='v999'},
   x=>{x.bindings[0].contractHash='wrong'},
   x=>{x.bindings[0].portId='absent'},
   x=>{x.contracts=[]}
  ];
  for(const mutate of bad){
   const input=structuredClone(r);mutate(input.nativeContracts);
   assert.throws(()=>store.saveAgreementDraft(bp,input));
   assert.equal(store.get(bp,'d1').revision,3);
  }
  assert.deepEqual(store.saveAgreementDraft(bp,r).nativeContracts,r.nativeContracts);
 }finally{store.close();}
});
test('CT21 DB04 DB13 native baseline outbox failure is atomic and retryable',()=>{
 const dir=mkdtempSync(join(tmpdir(),'native-rollback-'));const path=join(dir,'db.sqlite');const store=createSqliteDemandStore(path);let inspector;
 try{
  const {command}=ready(store,setup(store));
  inspector=new DatabaseSync(path);
  const before=inspector.prepare('SELECT count(*) AS n FROM command_receipt').get().n;
  inspector.exec("CREATE TRIGGER fail_native_outbox BEFORE INSERT ON outbox_event BEGIN SELECT RAISE(ABORT,'injected failure'); END;");
  assert.throws(()=>store.baselineAgreement(bp,command,permit));
  assert.equal(inspector.prepare('SELECT count(*) AS n FROM agreement_baseline').get().n,0);
  assert.equal(inspector.prepare('SELECT count(*) AS n FROM command_receipt').get().n,before);
  assert.equal(store.get(bp,'d1').revision,5);
  inspector.exec('DROP TRIGGER fail_native_outbox');
  assert.equal(store.baselineAgreement(bp,command,permit).status,'BASELINED');
 }finally{inspector?.close();store.close();rmSync(dir,{recursive:true,force:true});}
});
