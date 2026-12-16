import {describe,expect,it} from 'vitest'
import {candidateWorkspaceState} from '../src/client/candidate-work-state.ts'
import {createEditHistory,editDocument,undoDocument,redoDocument,resetDocument} from '../src/client/edit-history.ts'
const baseline='{"id":"c","description":"published"}'
const saved='{"id":"c","description":"saved"}'
const checkpoint={id:'candidate-1',contentHash:'a'.repeat(64),documentJson:saved}
describe('project candidate working copy',()=>{
 it('distinguishes a verified saved candidate from an unsaved change and the immutable publication',()=>{
  const history=createEditHistory(baseline)
  expect(candidateWorkspaceState(history)).toEqual({kind:'baseline'})
  const restored=editDocument(history,saved)
  expect(candidateWorkspaceState(restored,checkpoint)).toEqual({kind:'saved',candidate:checkpoint})
  const next=editDocument(restored,'{"id":"c","description":"new edit"}')
  expect(candidateWorkspaceState(next,checkpoint)).toEqual({kind:'editing'})
  expect(candidateWorkspaceState(undoDocument(next),checkpoint)).toEqual({kind:'saved',candidate:checkpoint})
  expect(candidateWorkspaceState(redoDocument(undoDocument(next)),checkpoint)).toEqual({kind:'editing'})
  expect(candidateWorkspaceState(resetDocument(next),checkpoint)).toEqual({kind:'baseline'})
 })
 it('does not mark an unverified copy or different content as saved',()=>{
  expect(candidateWorkspaceState(editDocument(createEditHistory(baseline),saved))).toEqual({kind:'editing'})
  expect(candidateWorkspaceState(editDocument(createEditHistory(baseline),saved+' '),checkpoint)).toEqual({kind:'editing'})
 })
})
