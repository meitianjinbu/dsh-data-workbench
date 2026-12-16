import {describe,expect,it} from 'vitest'
import {layoutDeclaredGraph,validatedPositions,preferredRelationDirection} from '../src/client/relation-layout.ts'
import type {RelationGraph} from '../src/client/declared-graph-slice.ts'
const graph:RelationGraph={nodes:[{id:'p',kind:'product',label:'product'},{id:'o',kind:'port',label:'port'},{id:'c',kind:'contract',label:'contract'},{id:'a',kind:'field',label:'field',pointer:'/a'}],edges:[{id:'1',source:'p',target:'o',relation:'EXPOSES',evidence:'DECLARED'},{id:'2',source:'o',target:'c',relation:'BINDS',evidence:'DECLARED'},{id:'3',source:'c',target:'a',relation:'DECLARES_FIELD',evidence:'DECLARED'}]}
describe('professional declared relation layout',()=>{
 it('chooses direction from actual canvas width, preserving explicit user choice',()=>{
  expect(preferredRelationDirection(350)).toBe('DOWN')
  expect(preferredRelationDirection(700)).toBe('RIGHT')
  expect(preferredRelationDirection(0)).toBe('RIGHT')
  expect(preferredRelationDirection(350,'RIGHT')).toBe('RIGHT')
  expect(preferredRelationDirection(900,'DOWN')).toBe('DOWN')
 })
 it.each(['RIGHT','DOWN'] as const)('uses real ELK layout along %s without changing published graph',async direction=>{
  const before=JSON.stringify(graph),positions=await layoutDeclaredGraph(graph,direction)
  expect(Object.keys(positions).sort()).toEqual(['a','c','o','p'])
  const axis=direction==='RIGHT'?'x':'y'
  expect(positions.p![axis]).toBeLessThan(positions.o![axis])
  expect(positions.o![axis]).toBeLessThan(positions.c![axis])
  expect(positions.c![axis]).toBeLessThan(positions.a![axis])
  expect(JSON.stringify(graph)).toBe(before)
 })
 it('rejects incomplete, repeated, foreign or nonfinite layout results',()=>{
  const rows=graph.nodes.map((node,i)=>({id:node.id,x:i*10,y:0}))
  expect(validatedPositions(graph,rows).a).toEqual({x:30,y:0})
  expect(()=>validatedPositions(graph,rows.slice(1))).toThrow()
  expect(()=>validatedPositions(graph,[...rows.slice(1),rows[1]!])).toThrow()
  expect(()=>validatedPositions(graph,[...rows.slice(1),{id:'foreign',x:0,y:0}])).toThrow()
  expect(()=>validatedPositions(graph,[...rows.slice(1),{id:'p',x:NaN,y:0}])).toThrow()
 })
})
