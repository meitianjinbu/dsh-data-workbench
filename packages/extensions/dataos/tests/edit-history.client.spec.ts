import { describe, expect, it } from 'vitest'
import { createEditHistory, editDocument, undoDocument, redoDocument, resetDocument, resolveFieldNavigation } from '../src/client/edit-history.ts'
describe('professional document interaction', () => {
  it('undoes and redoes edits without losing the published baseline', () => {
    const base = createEditHistory('{"name":"base"}')
    const edited = editDocument(editDocument(base,'{"name":"first"}'),'{"name":"second"}')
    const undone = undoDocument(edited)
    expect(undone.present).toBe('{"name":"first"}')
    expect(redoDocument(undone).present).toBe(edited.present)
    expect(resetDocument(edited).present).toBe(base.present)
    expect(editDocument(undone,'{"name":"third"}').future).toEqual([])
  })
  it('bounds local history and ignores no-op edits', () => {
    let h = createEditHistory('0')
    for (let i=1;i<=80;i++) h=editDocument(h,String(i))
    expect(h.past.length).toBe(50)
    expect(editDocument(h,'80')).toBe(h)
    expect(resetDocument(h).present).toBe('0')
  })
  it('accepts only exact native navigation fields at the verified revision', () => {
    const document={schema:[{name:'orders',properties:[{name:'amount'}]}]}
    const pointer='/schema/0/properties/0'
    expect(resolveFieldNavigation({dataosField:pointer,baseHash:'a'.repeat(64)},'a'.repeat(64),document)).toBe(pointer)
    expect(resolveFieldNavigation({dataosField:pointer,baseHash:'b'.repeat(64)},'a'.repeat(64),document)).toBeUndefined()
    expect(resolveFieldNavigation({dataosField:'/schema/0/properties/7',baseHash:'a'.repeat(64)},'a'.repeat(64),document)).toBeUndefined()
  })
})
