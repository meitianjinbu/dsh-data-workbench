import { describe, expect, it } from 'vitest'
import { resolveFocus, type WorkFocus } from '../src/client/focus.ts'
const target = { address:'dsh-resource://dataos-port/d1/sales/p1/v1/'+'a'.repeat(64)+'/out/'+'b'.repeat(64), baseHash:'c'.repeat(64), sessionId:'s1' }
const focus: WorkFocus = { ...target, kind:'dataos-object', requestId:'r1', mode:'suggest', section:'structure', pointer:'/schema/0/properties/0' }
describe('work focus boundary', () => {
  it('never opens a different session or baseline', () => {
    expect(resolveFocus(focus,{...target,sessionId:'s2',dirty:false},new Set())).toBe('reject')
    expect(resolveFocus(focus,{...target,baseHash:'d'.repeat(64),dirty:false},new Set())).toBe('reject')
  })
  it('defers dirty work and requires user approval for suggestions', () => {
    expect(resolveFocus(focus,{...target,dirty:true},new Set())).toBe('defer')
    expect(resolveFocus(focus,{...target,dirty:false},new Set())).toBe('suggest')
    expect(resolveFocus({...focus,mode:'active'},{...target,dirty:false},new Set())).toBe('suggest')
    expect(resolveFocus({...focus,mode:'active'},{...target,dirty:false,activeAuthorized:true},new Set())).toBe('apply')
  })
  it('deduplicates consumed requests and rejects arbitrary navigation', () => {
    expect(resolveFocus(focus,{...target,dirty:false},new Set(['r1']))).toBe('duplicate')
    expect(resolveFocus({...focus,pointer:'https://outside.example'},{...target,dirty:false},new Set())).toBe('reject')
  })
})
