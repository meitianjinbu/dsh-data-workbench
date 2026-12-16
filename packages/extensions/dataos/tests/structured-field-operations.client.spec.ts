import { describe, expect, it } from 'vitest'
import { applyFieldOperation, fieldParents, fieldValues } from '../src/client/field-editor.ts'
import { inspectContract } from '../src/client/contract-view.ts'
const base={kind:'DataContract',id:'c',version:'1',schema:[{name:'orders',properties:[{name:'details',logicalType:'object',properties:[{name:'amount',logicalType:'number',customProperties:[{property:'source',value:'erp'}]},{name:'currency'}]}]}]}
const raw=JSON.stringify(base),parent='/schema/0/properties/0',pointer=parent+'/properties/0'
describe('structured ODCS field operations',()=>{
  it('edits native metadata without losing extension properties or touching the base',()=>{
    const field=inspectContract(base).fields.find(f=>f.pointer===pointer)!.field
    const next=JSON.parse(applyFieldOperation(base,raw,raw,{kind:'edit',pointer,values:{...fieldValues(field),businessName:'Net amount',required:'true',unique:'false',semanticType:'measure'}}))
    expect(next.schema[0].properties[0].properties[0]).toMatchObject({name:'amount',businessName:'Net amount',required:true,unique:false,semanticType:'measure',customProperties:field.customProperties})
    expect(JSON.stringify(base)).toBe(raw)
  })
  it('adds and explicitly removes a nested field without changing siblings',()=>{
    expect(fieldParents(base).map(p=>p.pointer)).toEqual(['/schema/0',parent])
    const next=applyFieldOperation(base,raw,raw,{kind:'add',pointer:parent,values:{...fieldValues({}),name:'tax',logicalType:'number'}})
    expect(inspectContract(JSON.parse(next)).fields.map(f=>f.name)).toEqual(['details','amount','currency','tax'])
    const removed=applyFieldOperation(base,next,next,{kind:'remove',pointer:parent+'/properties/2'})
    expect(JSON.parse(removed)).toEqual(base)
  })
  it('refuses stale edits, duplicate names, invalid parents and destructive type conversions',()=>{
    const field=inspectContract(base).fields[0]!.field
    const values={...fieldValues(field),logicalType:'string'}
    expect(()=>applyFieldOperation(base,raw,raw,{kind:'edit',pointer:parent,values})).toThrow('NESTED_FIELDS_PRESENT')
    expect(()=>applyFieldOperation(base,raw,raw+' ',{kind:'remove',pointer})).toThrow('STALE_FIELD_EDIT')
    expect(()=>applyFieldOperation(base,raw,raw,{kind:'add',pointer:parent,values:{...fieldValues({}),name:'amount'}})).toThrow('DUPLICATE_FIELD_NAME')
    expect(()=>applyFieldOperation(base,raw,raw,{kind:'add',pointer,values:{...fieldValues({}),name:'x'}})).toThrow('UNKNOWN_FIELD_PARENT')
    expect(()=>applyFieldOperation(base,raw,raw,{kind:'remove',pointer:'/schema/0'})).toThrow('UNKNOWN_FIELD')
  })
})
