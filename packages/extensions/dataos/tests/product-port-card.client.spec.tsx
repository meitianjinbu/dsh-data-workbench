// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render} from '@testing-library/react'
import {ProductPortCard} from '../src/client/ProductPortToolView.tsx'
afterEach(cleanup)
describe('resolved port action card',()=>{
 it('opens nothing until the user clicks, and keeps the exact reference in both actions',()=>{
  const reference={address:'dsh-resource://dataos-port/test',productId:'orders',productVersion:'1',portId:'out',contractId:'c',contractVersion:'1',baseHash:'a'.repeat(64)}
  const open=vi.fn()
  const ui=render(<ProductPortCard reference={reference} open={open}/>)
  expect(open).not.toHaveBeenCalled()
  expect(ui.getByRole('region',{name:'调查依据与待判断事项'}).textContent).toContain('尚未判断是否满足当前业务目标')
  expect(ui.getByRole('region',{name:'调查依据与待判断事项'}).textContent).toContain('未取得数据访问许可')
  expect(ui.getByText('原始引用标识')).toBeTruthy()
  expect(ui.queryByRole('button',{name:'批准复用'})).toBeNull()
  fireEvent.click(ui.getByRole('button',{name:'打开契约工作区'}))
  expect(open).toHaveBeenLastCalledWith(reference,'contract')
  fireEvent.click(ui.getByRole('button',{name:'查看声明关系'}))
  expect(open).toHaveBeenLastCalledWith(reference,'relations')
  fireEvent.click(ui.getByRole('button',{name:'核查质量规则'}))
  expect(open).toHaveBeenLastCalledWith(reference,'quality')
 })
})
