// @vitest-environment jsdom
import {afterEach,describe,expect,it} from 'vitest'
import {cleanup,render,screen} from '@testing-library/react'
import {WorkScopeLine} from '../src/client/WorkScope.tsx'
const work={projectId:'project-1',demandId:'d1',sessionId:'s1',title:'Renewal work',revision:2,status:'ANALYZING'}
afterEach(cleanup)
describe('verified work scope presentation',()=>{
 it('displays verified project and work together',()=>{
  render(<WorkScopeLine work={work} sessionId="s1" demandId="d1"/>)
  expect(screen.getByText('项目 project-1')).toBeTruthy()
  expect(screen.getByText('Renewal work')).toBeTruthy()
 })
 it('removes previous title and project when scope is mismatched or unavailable',()=>{
  const ui=render(<WorkScopeLine work={work} sessionId="s1" demandId="d2"/>)
  expect(screen.getByText('工作情境不一致')).toBeTruthy()
  expect(screen.queryByText('Renewal work')).toBeNull()
  ui.rerender(<WorkScopeLine work={undefined} sessionId="s1" demandId="d1"/>)
  expect(screen.getByText('未确认工作归属')).toBeTruthy()
  expect(screen.queryByText('项目 project-1')).toBeNull()
 })
})
