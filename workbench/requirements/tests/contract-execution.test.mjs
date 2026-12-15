import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {compileContractQuality,executeContractQuality} from '../src/contract-execution.mjs'
import {nativeDocumentHash} from '../src/native-contracts.mjs'
const contract={apiVersion:'v3.2.0',kind:'DataContract',id:'renewal',version:'1.0.0',schema:[{name:'renewal',properties:[{name:'account_id',logicalType:'string'}],quality:[{id:'duplicates',type:'sql',query:'SELECT COUNT(*) FROM duplicates',mustBe:0},{id:'volume',type:'sql',query:'SELECT COUNT(*) FROM renewal',mustBeGreaterOrEqualTo:1}]}]}
const source={id:'renewal-snapshot',version:'1',contentHash:'a'.repeat(64)}
test('real SQLite execution yields exact rule evidence and catches actual threshold failure',async()=>{
 const db=new DatabaseSync(':memory:')
 try{
  db.exec('CREATE TABLE renewal(account_id TEXT); INSERT INTO renewal VALUES (\'a\'),(\'b\'); CREATE VIEW duplicates AS SELECT account_id FROM renewal GROUP BY account_id HAVING COUNT(*)>1')
  const plan=compileContractQuality(contract,source)
  const adapter=async({rule,sourceRef})=>({ruleHash:rule.ruleHash,sourceRef,value:db.prepare(rule.query).get()['COUNT(*)'],executionRef:'fixture:sqlite'})
  const pass=await executeContractQuality(plan,adapter)
  assert.equal(pass.status,'PASS')
  assert.equal(pass.contractHash,nativeDocumentHash(contract))
  assert.equal(pass.authorized,false)
  assert.equal(pass.results.length,2)
  db.exec("INSERT INTO renewal VALUES ('a')")
  const next=compileContractQuality(contract,{...source,version:'2',contentHash:'b'.repeat(64)})
  const fail=await executeContractQuality(next,adapter)
  assert.equal(fail.status,'FAIL')
  assert.equal(fail.results[0].actual,1)
  assert.notEqual(fail.evidenceHash,pass.evidenceHash)
 }finally{db.close()}
})
test('unsupported or ambiguous quality rules cannot silently pass',async()=>{
 const bad=structuredClone(contract)
 bad.schema[0].quality.push({type:'library',metric:'unknown',mustBe:0})
 assert.throws(()=>compileContractQuality(bad,source))
 const plan=compileContractQuality(contract,source)
 const result=await executeContractQuality(plan,async({rule,sourceRef})=>({ruleHash:rule.ruleHash,sourceRef:{...sourceRef,version:'wrong'},value:0,executionRef:'fixture'}))
 assert.equal(result.status,'ERROR')
 const unavailable=await executeContractQuality(plan,async()=>{throw Error('unavailable')})
 assert.equal(unavailable.status,'ERROR')
 const tampered=structuredClone(plan);tampered.rules[0].query='SELECT 0'
 await assert.rejects(()=>executeContractQuality(tampered,async()=>({})))
})
