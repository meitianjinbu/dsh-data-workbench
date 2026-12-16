import {describe,expect,it} from 'vitest'
import {intakeEditorCandidate,type EditorScope} from '../src/client/editor-intake.ts'
const base={kind:'DataContract',id:'c',version:'1',apiVersion:'v3.2.0',status:'active',schema:[{name:'orders',properties:[{name:'amount',description:'old'}]}]}
const raw=JSON.stringify(base)
const source={},scope:EditorScope={channel:'a',snapshot:'r1',origin:'https://editor.example',source}
const data={kind:'dataos-editor-candidate-v1',channel:'a',snapshot:'r1',documentJson:raw}
function input(overrides:Record<string,unknown>={},current=raw){return intakeEditorCandidate(scope,{origin:scope.origin,source,data:{...data,...overrides}},base,raw,current)}
describe('scoped upstream editor intake',()=>{
 it('returns only a normalized local candidate; unchanged roundtrip is a no-op',()=>{
  expect(input()).toEqual({status:'unchanged'})
  const changed={...base,description:'new',customProperties:[{property:'source',value:'erp'}]}
  const result=input({documentJson:JSON.stringify(changed)})
  expect(result.status).toBe('candidate')
  if(result.status==='candidate')expect(JSON.parse(result.documentJson)).toEqual(changed)
 })
 it('rejects cross-frame, wrong origin, wrong channel, old snapshot, and stale host drafts',()=>{
  for(const ev of [{origin:scope.origin,source:{},data},{origin:'https://other.example',source,data}])expect(intakeEditorCandidate(scope,ev,base,raw,raw)).toEqual({status:'rejected',reason:'source'})
  expect(input({channel:'b'})).toEqual({status:'rejected',reason:'scope'})
  expect(input({snapshot:'r0'})).toEqual({status:'rejected',reason:'scope'})
  expect(input({},raw+' ')).toEqual({status:'rejected',reason:'stale'})
 })
 it('rejects identity and lifecycle changes, malformed and oversized documents',()=>{
  for(const patch of [{id:'other'},{version:'2'},{status:'retired'},{apiVersion:'v3.1.0'}])expect(input({documentJson:JSON.stringify({...base,...patch})})).toEqual({status:'rejected',reason:'identity'})
  for(const documentJson of ['{','[]',' '.repeat(2_000_001)])expect(input({documentJson})).toEqual({status:'rejected',reason:'document'})
 })
})
