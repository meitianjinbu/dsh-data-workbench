import {describe,it,expect} from 'vitest'
import {DockController,dockPaneIds,findTabPane} from '@deepseek-ai/dsh-client-ui-dockkit/client'
import {projectDockContent,projectDockKind,openProjectDockView,projectDockEditor} from '../src/client/project-contract-dock.ts'
describe('project contract workspace docking',()=>{
 const scope='exact-project-demand-port-release'
 function setup(){const dock=new DockController();dock.setExpanded(true);const editor=projectDockEditor(dock,scope);return {dock,editor}}
 it('opens an actual adjacent relation pane, deduplicates and keeps editor identity',()=>{
  const {dock,editor}=setup()
  const relations=openProjectDockView(dock,scope,'relations','adjacent',true)
  const state=dock.getSnapshot().state
  expect(dockPaneIds(state)).toHaveLength(2)
  expect(findTabPane(state,editor).id).not.toBe(findTabPane(state,relations).id)
  expect(openProjectDockView(dock,scope,'relations','adjacent',true)).toBe(relations)
  expect(Object.keys(dock.getSnapshot().state.tabs)).toHaveLength(2)
  expect(projectDockKind(scope,state.tabs[editor]!)).toBe('editor')
  expect(projectDockKind('different-demand',state.tabs[editor]!)).toBeUndefined()
 })
 it('keeps one pane when the physical room does not permit a split; routes evidence into an existing comparison pane',()=>{
  const {dock,editor}=setup()
  const relations=openProjectDockView(dock,scope,'relations','adjacent',false)
  expect(dockPaneIds(dock.getSnapshot().state)).toHaveLength(1)
  expect(findTabPane(dock.getSnapshot().state,relations).id).toBe(findTabPane(dock.getSnapshot().state,editor).id)
  openProjectDockView(dock,scope,'relations','adjacent',true)
  const evidence=openProjectDockView(dock,scope,'evidence','adjacent',true)
  expect(dockPaneIds(dock.getSnapshot().state)).toHaveLength(2)
  expect(findTabPane(dock.getSnapshot().state,evidence).id).toBe(findTabPane(dock.getSnapshot().state,relations).id)
 })
 it('floats and reopens one exact view without moving or losing the editor, and rejects scoped content mismatch',()=>{
  const {dock,editor}=setup()
  const relations=openProjectDockView(dock,scope,'relations','float',true)
  const state=dock.getSnapshot().state
  expect(findTabPane(state,relations).host).toBe('float')
  expect(findTabPane(state,editor).host).toBe('dock')
  expect(openProjectDockView(dock,scope,'relations','adjacent',true)).toBe(relations)
  expect(dock.getSnapshot().state.floats).toHaveLength(1)
  const tab=state.tabs[relations]!
  expect(projectDockKind(scope,{...tab,contentId:projectDockContent(scope,'evidence')})).toBeUndefined()
  dock.closeTab(relations)
  expect(dock.getSnapshot().state.tabs[editor]).toBeDefined()
  const reopened=openProjectDockView(dock,scope,'relations','adjacent',true)
  expect(reopened).not.toBe(relations)
  expect(dock.getSnapshot().state.floats).toHaveLength(0)
 })
})
