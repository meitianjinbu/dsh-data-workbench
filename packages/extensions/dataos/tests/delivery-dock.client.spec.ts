import {describe,expect,it} from 'vitest'
import {DockController,dockPaneIds,findTabPane} from '@deepseek-ai/dsh-client-ui-dockkit/client'
import {evidenceContentId,evidenceKind,openEvidence,compareEvidence} from '../src/client/delivery-dock.ts'

const scope={projectId:'p',demandId:'d',revision:9}
describe('domain evidence dock intents',()=>{
 it('reopens by exact scope and kind without duplicating a work tab',()=>{
  const dock=new DockController()
  const id=openEvidence(dock,scope,'handoff')
  expect(openEvidence(dock,scope,'handoff')).toBe(id)
  const tab=dock.getSnapshot().state.tabs[id]
  if(!tab)throw new Error("DockKit did not retain the opened evidence tab")
  expect(evidenceKind(scope,tab)).toBe('handoff')
  expect(evidenceKind({...scope,revision:10},tab)).toBeUndefined()
  expect(evidenceKind({...scope,projectId:'other'},tab)).toBeUndefined()
  expect(evidenceKind(scope,{...tab,kind:'unknown'})).toBeUndefined()
  expect(Object.keys(dock.getSnapshot().state.tabs)).toHaveLength(1)
  dock.closeTab(id)
  expect(Object.keys(dock.getSnapshot().state.tabs)).toHaveLength(0)
  expect(openEvidence(dock,scope,'handoff')).not.toBe(id)
 })
 it('compares two real evidence tabs in actual DockKit panes and leaves one when closed',()=>{
  const dock=new DockController()
  const handoff=openEvidence(dock,scope,'handoff')
  expect(compareEvidence(dock,scope,false)).toBe(false)
  expect(dockPaneIds(dock.getSnapshot().state)).toHaveLength(1)
  expect(compareEvidence(dock,scope,true)).toBe(true)
  let state=dock.getSnapshot().state
  const verification=Object.values(state.tabs).find(t=>t.contentId===evidenceContentId(scope,'verification'))!
  expect(dockPaneIds(state)).toHaveLength(2)
  expect(findTabPane(state,handoff).id).not.toBe(findTabPane(state,verification.id).id)
  expect(compareEvidence(dock,scope,true)).toBe(true)
  expect(Object.keys(dock.getSnapshot().state.tabs)).toHaveLength(2)
  dock.closeTab(verification.id)
  state=dock.getSnapshot().state
  expect(Object.keys(state.tabs)).toEqual([handoff])
 })
 it('never forcibly redocks a floating evidence tab or creates a duplicate',()=>{
  const dock=new DockController()
  const handoff=openEvidence(dock,scope,'handoff')
  dock.floatTab(handoff)
  expect(compareEvidence(dock,scope,true)).toBe(false)
  expect(dock.getSnapshot().state.floats).toHaveLength(1)
  expect(Object.values(dock.getSnapshot().state.tabs).filter(t=>t.kind==='handoff')).toHaveLength(1)
 })
})
