import {describe,it,expect,vi} from 'vitest'
import {createWorkbenchNavigation} from '../src/client/workbench-navigation.ts'
import type {WorkTarget} from '../src/client/workbench-projection.ts'
import type {WorkFollower} from '../src/client/authorized-work-stream.ts'
const target:WorkTarget={projectId:'orders',demandId:'daily',sessionId:null}
const follow:WorkFollower=async function*(){yield {status:'unavailable'}}
describe('DataOS external-store route intent',()=>{
 it('publishes focus and project restoration even if the slot props are reused',()=>{
  const nav=createWorkbenchNavigation(),listener=vi.fn()
  const unsubscribe=nav.subscribe(listener),initial=nav.getSnapshot()
  nav.focus(target,follow,'projects')
  expect(nav.getSnapshot()).not.toBe(initial)
  expect(nav.getSnapshot().focus).toMatchObject({target,origin:'projects'})
  expect(nav.closeFocus()).toBe('projects')
  expect(nav.getSnapshot().returnProject).toBe('orders')
  expect(listener).toHaveBeenCalledTimes(2)
  nav.global()
  expect(nav.getSnapshot().returnProject).toBeUndefined()
  expect(nav.getSnapshot().focus).toBeUndefined()
  unsubscribe()
  nav.focus(target,follow,'home')
  expect(listener).toHaveBeenCalledTimes(3)
 })
 it('retains origin only for an exact Session/demand/project intent',()=>{
  const nav=createWorkbenchNavigation()
  const bound={...target,sessionId:'session'}
  nav.focus(bound,follow,'projects')
  nav.focus(bound,follow)
  expect(nav.getSnapshot().focus?.origin).toBe('projects')
  nav.focus({...bound,projectId:'foreign'},follow)
  expect(nav.getSnapshot().focus?.origin).toBe('home')
  expect(nav.closeFocus()).toBe('home')
  expect(nav.getSnapshot().returnProject).toBeUndefined()
 })
})
