import {describe,expect,it} from 'vitest'
import {canLocatePublishedField,filterDeclaredFields,projectDeclaredPort} from '../src/client/relation-projection.ts'
import type {PortView} from '../src/client/contract-view.ts'
import type {PortRequest} from '../src/types.ts'
const port:PortRequest={demandId:'d',portId:'out',releaseHash:'b'.repeat(64),productRef:{kind:'DataProduct',domainId:'sales',id:'p',version:'1',contentHash:'a'.repeat(64)}}
const base={kind:'DataContract',id:'c',version:'1',schema:[{name:'orders',properties:[{name:'amount',description:'old'},{name:'currency'}]}]}
const view:PortView={productName:'Orders',port:{id:'out',description:''},contractRef:{id:'c',version:'1',contentHash:'c'.repeat(64)},contract:base}
const pointer='/schema/0/properties/0'
describe('published relation navigation',()=>{
  it('allows semantic edits but rejects stale structure, missing and invalid draft',()=>{
    const edited=structuredClone(base)
    edited.schema[0]!.properties[0]!.description='new'
    expect(canLocatePublishedField(base,edited,pointer)).toBe(true)
    edited.schema[0]!.properties.reverse()
    expect(canLocatePublishedField(base,edited,pointer)).toBe(false)
    expect(canLocatePublishedField(base,undefined,pointer)).toBe(false)
    expect(canLocatePublishedField(base,base,'/schema/0/properties/99')).toBe(false)
  })
  it('filters only published field nodes, by text or exact path fragment',()=>{
    const {nodes}=projectDeclaredPort(port,view)
    expect(filterDeclaredFields(nodes,'').length).toBe(2)
    expect(filterDeclaredFields(nodes,' AMOUNT ').map(n=>n.pointer)).toEqual([pointer])
    expect(filterDeclaredFields(nodes,'/properties/1').map(n=>n.label)).toEqual(['orders / currency'])
    expect(filterDeclaredFields(nodes,'no-match')).toEqual([])
  })
})
