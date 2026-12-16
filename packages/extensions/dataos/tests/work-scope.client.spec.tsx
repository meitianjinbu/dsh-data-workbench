// @vitest-environment jsdom
import {afterEach,describe,expect,it} from 'vitest'
import {cleanup,render,screen} from '@testing-library/react'
import {DecisionScopeLine,WorkScopeLine} from '../src/client/WorkScope.tsx'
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

describe('decision context uses native request and authorized project',()=>{
 const pending={kind:'approval',key:'approval:1',sessionId:'s1'}
 it('shows exact project and request type but never adds a decision action',()=>{
  render(<DecisionScopeLine work={work} sessionId="s1" pending={pending}/>)
  expect(screen.getByText('待操作审批')).toBeTruthy()
  expect(screen.getByText('Renewal work')).toBeTruthy()
  expect(screen.getByText('项目 project-1 / 需求 d1 · r2')).toBeTruthy()
  expect(screen.getByText('仅处理当前原生请求，不代表业务验收或发布。')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
 })
 it('removes data on scope change, revocation and pending withdrawal',()=>{
  const ui=render(<DecisionScopeLine work={work} sessionId="s1" pending={pending}/>)
  ui.rerender(<DecisionScopeLine work={undefined} sessionId="s1" pending={pending}/>)
  expect(screen.queryByText('Renewal work')).toBeNull()
  expect(screen.queryByLabelText('决策工作情境')).toBeNull()
  ui.rerender(<DecisionScopeLine work={work} sessionId="s2" pending={{...pending,sessionId:'s2'}}/>)
  expect(screen.queryByText('Renewal work')).toBeNull()
  ui.rerender(<DecisionScopeLine work={work} sessionId="s1" pending={{...pending,sessionId:'s2'}}/>)
  expect(screen.queryByLabelText('决策工作情境')).toBeNull()
  ui.rerender(<DecisionScopeLine work={work} sessionId="s1" pending={undefined}/>)
  expect(screen.queryByLabelText('决策工作情境')).toBeNull()
 })
 it('labels plan review and clarification without implying domain settlement',()=>{
  const ui=render(<DecisionScopeLine work={work} sessionId="s1" pending={{...pending,kind:'plan-review'}}/>)
  expect(screen.getByText('待审阅方案')).toBeTruthy()
  ui.rerender(<DecisionScopeLine work={work} sessionId="s1" pending={{...pending,kind:'question'}}/>)
  expect(screen.getByText('待补充信息')).toBeTruthy()
  ui.rerender(<DecisionScopeLine work={work} sessionId="s1" pending={{...pending,answerable:false}}/>)
  expect(screen.queryByLabelText('决策工作情境')).toBeNull()
 })
})
