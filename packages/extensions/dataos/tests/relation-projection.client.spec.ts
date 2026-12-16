import { describe, expect, it } from 'vitest'
import { projectDeclaredPort } from '../src/client/relation-projection.ts'
import type { PortRequest } from '../src/types.ts'
import type { PortView } from '../src/client/contract-view.ts'
const port: PortRequest = {demandId:'d',portId:'out',releaseHash:'b'.repeat(64),productRef:{kind:'DataProduct',domainId:'sales',id:'p',version:'1',contentHash:'a'.repeat(64)}}
const view: PortView = {productName:'Orders',port:{id:'out',description:''},contractRef:{id:'c',version:'1',contentHash:'c'.repeat(64)},contract:{id:'c',version:'1',kind:'DataContract',schema:[{name:'orders',properties:[{name:'amount',logicalType:'number'}]}]}}
describe('authorized declaration projection',()=>{
 it('preserves exact revision identities, field pointers and declaration evidence',()=>{
  const graph=projectDeclaredPort(port,view)
  expect(graph.nodes.map(x=>x.kind)).toEqual(['product','port','contract','field'])
  expect(graph.nodes[3]?.pointer).toBe('/schema/0/properties/0')
  expect(graph.edges.every(x=>x.evidence==='DECLARED')).toBe(true)
  expect(graph.nodes[0]?.id).toContain(port.productRef.contentHash)
  expect(graph.nodes[2]?.id).toContain(view.contractRef.contentHash)
 })
 it('rejects unrelated port and does not manufacture observed lineage',()=>{
  expect(()=>projectDeclaredPort({...port,portId:'other'},view)).toThrow('PORT_SCOPE_MISMATCH')
  expect(projectDeclaredPort(port,view).edges.map(x=>x.relation)).toEqual(['EXPOSES','BINDS','DECLARES_FIELD'])
 })
})
