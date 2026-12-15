import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSqliteDemandStore} from '../src/sqlite-commands.mjs';
import {resolveAgreementReferences} from '../src/domain-artifacts.mjs';
const business={tenantId:'a',actorId:'user',roles:['BUSINESS'],projectIds:['p1']};
const bp={tenantId:'a',actorId:'bp',roles:['DATA_BP'],projectIds:['p1']};
const ref=(kind,id,revision=1)=>({kind,id,revision});
const scope={tenantId:'a',demandId:'d1'};
const av=value=>({value,origin:'USER_STATED',sourceRefs:[]});
const intent={...scope,id:'intent',revision:1,goal:av('Monthly account review'),problem:av('Reporting gap'),value:av('Reliable reporting'),usageCases:[],rules:[],constraints:[],serviceExpectations:[],consumptionRequirements:[]};
const semantic={...scope,id:'semantic',revision:1,entities:[],grain:['account','month'],relationships:[],dimensions:[],metrics:[],invariants:[]};
const assessment={...scope,id:'assessment',revision:1,required:[],candidates:[],bindings:[],gaps:[],claimRefs:[],evidenceRefs:[],route:'R0',capabilityGaps:[]};
const proposal={...scope,id:'proposal',revision:1,route:'R0',intentRef:ref('BusinessIntent','intent'),semanticRef:ref('SemanticSpecification','semantic'),assessmentRef:ref('CapabilityAssessment','assessment'),scope:[],exclusions:[],dependencies:[],risks:[],issueIds:[],evidenceRefs:[],status:'CANDIDATE',components:[]};
const records=[['BusinessIntent',intent],['SemanticSpecification',semantic],['CapabilityAssessment',assessment],['SolutionProposal',proposal]].map(([kind,document])=>({kind,document}));
test('DB09 DB11 G04 immutable domain artifacts survive reopen; invalid scope or revision cannot mutate',()=>{
 const dir=mkdtempSync(join(tmpdir(),'domain-artifacts-'));const path=join(dir,'db.sqlite');let store=createSqliteDemandStore(path);
 try{
  store.submit(business,{demandId:'d1',commandId:'submit',idempotencyKey:'submit',payload:{title:'Account review',projectId:'p1',intake:{message:'Monthly account review',sourceRefs:[],attachments:[]}}});
  store.advance(bp,{demandId:'d1',commandId:'claim',idempotencyKey:'claim',expectedRevision:1,payload:{next:'ANALYZING'}});
  const command={demandId:'d1',commandId:'artifact',idempotencyKey:'artifact',expectedRevision:2,kind:'BusinessIntent',document:intent};
  for(const [actor,change] of [[business,{}],[bp,{document:{...intent,tenantId:'other'}}],[bp,{document:{...intent,revision:2}}],[bp,{kind:'Agreement'}]])assert.throws(()=>store.saveDomainArtifact(actor,{...command,...change}));
  assert.equal(store.get(bp,'d1').revision,2);
  const saved=store.saveDomainArtifact(bp,command);
  assert.equal(saved.authorized,false);assert.deepEqual(saved.document,intent);
  assert.deepEqual(store.saveDomainArtifact(bp,command),saved);
  assert.throws(()=>store.saveDomainArtifact(bp,{...command,commandId:'other',idempotencyKey:'other',expectedRevision:3}));
  store.close();store=createSqliteDemandStore(path);
  assert.deepEqual(store.getDomainArtifact(bp,{demandId:'d1',...ref('BusinessIntent','intent')}),saved);
  assert.throws(()=>store.getDomainArtifact({...bp,tenantId:'b'},{demandId:'d1',...ref('BusinessIntent','intent')}));
 }finally{store.close();rmSync(dir,{recursive:true,force:true});}
});
test('G09 exact reference resolution rejects absent, stale, mismatched and cross-scope artifacts',()=>{
 const agreement={...scope,intentRef:proposal.intentRef,semanticRef:proposal.semanticRef,assessmentRef:proposal.assessmentRef,proposalRef:ref('SolutionProposal','proposal'),decisionRefs:[],components:[],consumptionRequirements:[]};
 const lookup=r=>records.find(x=>x.kind===r.kind&&x.document.id===r.id&&x.document.revision===r.revision);
 const read=r=>{const x=lookup(r);return x&&{...x,contentHash:'fixture-hash',latestRevision:x.document.revision}};
 assert.equal(resolveAgreementReferences(agreement,read).length,4);
 assert.throws(()=>resolveAgreementReferences(agreement,r=>r.kind==='SemanticSpecification'?null:read(r)));
 assert.throws(()=>resolveAgreementReferences(agreement,r=>r.kind==='BusinessIntent'?{...read(r),latestRevision:2}:read(r)));
 assert.throws(()=>resolveAgreementReferences(agreement,r=>r.kind==='SemanticSpecification'?{...read(r),document:{...semantic,tenantId:'other'}}:read(r)));
 assert.throws(()=>resolveAgreementReferences(agreement,r=>r.kind==='SolutionProposal'?{...read(r),document:{...proposal,semanticRef:ref('SemanticSpecification','other')}}:read(r)));
});
