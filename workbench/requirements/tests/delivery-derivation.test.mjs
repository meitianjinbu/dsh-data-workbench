import test from 'node:test'
import assert from 'node:assert/strict'
import {deriveDraftPackages} from '../src/delivery-derivation.mjs'
const c={id:'metric',type:'METRIC',action:'REUSE',workScope:'NONE',specification:{metricId:'m'}}
test('reuse creates no development package; dashboard configuration remains non-development',()=>{const result=deriveDraftPackages([c,{id:'bi',type:'BI_DASHBOARD',action:'CREATE',workScope:'CONFIGURATION',specification:{dashboard:'renewals'}}]);assert.equal(result.length,1);assert.equal(result[0].kind,'NON_DEVELOPMENT_WORK');assert.equal(result[0].authorized,false)})
test('reuse cannot silently generate development; duplicate components reject',()=>{assert.throws(()=>deriveDraftPackages([{...c,workScope:'DEVELOPMENT'}]),/REUSE_DEVELOPMENT_CONFLICT/);assert.throws(()=>deriveDraftPackages([c,c]),/INVALID_COMPONENT/)})
