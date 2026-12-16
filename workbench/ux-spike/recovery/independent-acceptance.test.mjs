import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyAcceptanceFixture} from './independent-acceptance.mjs';
for(const id of ['A01','A02','A03']){
 test(id+' independent SQL fixture rejects wrong implementation and accepts corrected implementation',()=>{
  const bad=verifyAcceptanceFixture(id,'incorrect'),good=verifyAcceptanceFixture(id,'correct');
  assert.equal(bad.pass,false);assert.equal(good.pass,true);
  assert.equal(good.authorized,false);assert.equal(good.engine,'SQLite');assert.equal(good.fixture,true);
  assert.equal(good.rowsMatch,true);
 });
}
test('rejects unknown case or arbitrary SQL and omits sensitive sample values',()=>{
 assert.throws(()=>verifyAcceptanceFixture('A04','correct'));
 assert.throws(()=>verifyAcceptanceFixture('A01','SELECT 1'));
 const bad=verifyAcceptanceFixture('A03','incorrect');
 assert.equal(bad.columnsMatch,false);
 assert.equal(bad.actualColumns.includes('contact'),true);
 assert.equal(JSON.stringify(bad).includes('fixture-contact'),false);
});
