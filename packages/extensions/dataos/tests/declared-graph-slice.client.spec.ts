import {describe,expect,it} from 'vitest'
import {declaredGraphSlice,declaredTrace} from '../src/client/declared-graph-slice.ts'
import type {RelationGraph} from '../src/client/declared-graph-slice.ts'
const graph:RelationGraph={nodes:[{id:'p',kind:'product',label:'p'},{id:'o',kind:'port',label:'o'},{id:'c',kind:'contract',label:'c'},{id:'a',kind:'field',label:'a',pointer:'/a'},{id:'b',kind:'field',label:'b',pointer:'/b'}],edges:[{id:'1',source:'p',target:'o',relation:'EXPOSES',evidence:'DECLARED'},{id:'2',source:'o',target:'c',relation:'BINDS',evidence:'DECLARED'},{id:'3',source:'c',target:'a',relation:'DECLARES_FIELD',evidence:'DECLARED'},{id:'4',source:'c',target:'b',relation:'DECLARES_FIELD',evidence:'DECLARED'}]}
describe('declared graph work projection',()=>{
 it('keeps published parent chain and only the visible field edges',()=>{
  const before=JSON.stringify(graph)
  expect(declaredGraphSlice(graph,['b','missing']).nodes.map(n=>n.id)).toEqual(['p','o','c','b'])
  expect(declaredGraphSlice(graph,['b']).edges.map(e=>e.id)).toEqual(['1','2','4'])
  expect(JSON.stringify(graph)).toBe(before)
 })
 it('traces selected field to ancestors without presenting siblings as impacted',()=>{
  expect([...declaredTrace(graph,'a').edges].sort()).toEqual(['1','2','3'])
  expect([...declaredTrace(graph,'a').nodes].sort()).toEqual(['a','c','o','p'])
  expect([...declaredTrace(graph,'c').edges].sort()).toEqual(['1','2','3','4'])
  expect(declaredTrace(graph,'missing').nodes.size).toBe(0)
 })
})
