import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateTrace} from './check.mjs';
const load=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url),'utf8'));
for(const [name,links,code] of [['missing',[],'TRACE_INVALID_REQUIREMENT_LINK'],['unknown',['UNKNOWN'],'TRACE_INVALID_REQUIREMENT_LINK'],['duplicate',['G04','G04'],'TRACE_INVALID_REQUIREMENT_LINK'],['wrong owner',['G10'],'TRACE_MISSING_OWNER_LINK']])test('trace rejects '+name+' requirement links',()=>{const trace=load('SPEC-TRACE.json');trace.definitions[0].requirements=links;assert.ok(validateTrace(trace,load('DELIVERY-STATE.json')).includes(code+':#/$defs/VersionedRef'));});

test('clause inventory rejects omission',()=>{const trace=load('SPEC-TRACE.json');trace.clauses.pop();assert.ok(validateTrace(trace,load('DELIVERY-STATE.json')).includes('CLAUSE_INVENTORY_DRIFT'));});
test('clause rejects unknown requirement',()=>{const trace=load('SPEC-TRACE.json');trace.clauses[0].requirements=['UNKNOWN'];assert.ok(validateTrace(trace,load('DELIVERY-STATE.json')).includes('CLAUSE_INVALID_LINK:C01'));});
