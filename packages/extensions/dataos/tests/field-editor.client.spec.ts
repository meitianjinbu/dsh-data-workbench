import { describe, expect, it } from 'vitest'
import { editFieldDescription, projectDraft } from '../src/client/field-editor.ts'
const base = { kind:'DataContract', id:'c', version:'1', schema:[{name:'orders',properties:[{name:'details',properties:[{name:'amount',logicalType:'number',extra:{keep:true}}]}]}], extension:{keep:'yes'} }
const pointer='/schema/0/properties/0/properties/0'
describe('native structured field editor', () => {
  it('changes only the selected nested field description and preserves unknown fields', () => {
    const raw=JSON.stringify(base)
    const next=JSON.parse(editFieldDescription(base,raw,raw,pointer,'Net amount'))
    expect(next.schema[0].properties[0].properties[0]).toEqual({name:'amount',logicalType:'number',extra:{keep:true},description:'Net amount'})
    expect(next.extension).toEqual(base.extension)
    expect(base.schema[0]?.properties[0]?.properties[0]).not.toHaveProperty('description')
  })
  it('rejects stale editing snapshots, invalid pointers and identity changes', () => {
    const raw=JSON.stringify(base)
    expect(()=>editFieldDescription(base,raw,raw+' ',pointer,'x')).toThrow('STALE_FIELD_EDIT')
    expect(()=>editFieldDescription(base,raw,raw,'/schema/0','x')).toThrow('UNKNOWN_FIELD')
    const changed=JSON.stringify({...base,id:'other'})
    expect(()=>editFieldDescription(base,changed,changed,pointer,'x')).toThrow('IDENTITY_CHANGE')
    expect(projectDraft(base,'{')).toBeUndefined()
    expect(projectDraft(base,changed)).toBeUndefined()
  })
  it('does not rewrite an unchanged draft', () => {
    const document=JSON.parse(editFieldDescription(base,JSON.stringify(base),JSON.stringify(base),pointer,'Same'))
    const raw=JSON.stringify(document)
    expect(editFieldDescription(base,raw,raw,pointer,'Same')).toBe(raw)
  })
})
