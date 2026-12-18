import {describe,expect,it} from 'vitest'
import {declaredTraceSlice,type RelationGraph} from '../src/client/declared-graph-slice.ts'
const graph:RelationGraph={nodes:[{id:'p',kind:'product',label:'product'},{id:'o',kind:'port',label:'port'},{id:'c',kind:'contract',label:'contract'},{id:'a',kind:'field',label:'field',pointer:'/a'}],edges:[{id:'1',source:'p',target:'o',relation:'EXPOSES',evidence:'DECLARED'},{id:'2',source:'o',target:'c',relation:'BINDS',evidence:'DECLARED'},{id:'3',source:'c',target:'a',relation:'DECLARES_FIELD',evidence:'DECLARED'}]}
describe('DataOS declared relation path',()=>{
 it('isolates the selected declaration path without inventing edges or losing parents',()=>{
  const branched:RelationGraph={nodes:[...graph.nodes,{id:'b',kind:'field',label:'Other',pointer:'/b'}],edges:[...graph.edges,{id:'4',source:'c',target:'b',relation:'DECLARES_FIELD',evidence:'DECLARED'}]}
  expect(declaredTraceSlice(branched,'a')).toEqual(graph)
  expect(declaredTraceSlice(branched,'c')).toEqual(branched)
  expect(declaredTraceSlice(branched,'missing')).toBe(branched)
  expect(branched.nodes).toHaveLength(5)
 })
})
