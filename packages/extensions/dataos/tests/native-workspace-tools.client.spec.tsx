// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render} from '@testing-library/react'
import {NativeWorkspaceTools} from '../src/client/NativeWorkspaceTools.tsx'
afterEach(cleanup)
describe('native workbench launch controls',()=>{
 it('opens a native relationship pane and only launches user-confirmed HTTPS links',()=>{
  const relation=vi.fn((_placement:'adjacent'|'float')=>true),browser=vi.fn((_url:string)=>true)
  const ui=render(<NativeWorkspaceTools openRelations={relation} openBrowser={browser}/>)
  fireEvent.click(ui.getByRole('button',{name:'并排查看关系'}))
  expect(relation).toHaveBeenCalledWith('adjacent')
  fireEvent.click(ui.getByRole('button',{name:'浮动查看关系'}))
  expect(relation).toHaveBeenNthCalledWith(2,'float')
  expect(relation).toHaveBeenCalledTimes(2)
  fireEvent.click(ui.getByRole('button',{name:'打开专业平台'}))
  fireEvent.click(ui.getByRole('button',{name:'Flink'}))
  fireEvent.change(ui.getByLabelText('Flink 控制台地址'),{target:{value:'javascript:alert(1)'}})
  fireEvent.click(ui.getByRole('button',{name:'在原生浏览器中打开'}))
  expect(browser).not.toHaveBeenCalled()
  fireEvent.change(ui.getByLabelText('Flink 控制台地址'),{target:{value:'https://flink.example/console'}})
  expect(browser).not.toHaveBeenCalled()
  fireEvent.click(ui.getByRole('button',{name:'在原生浏览器中打开'}))
  expect(browser).toHaveBeenCalledWith('https://flink.example/console')
 })
 it('reports a failed native relation launch instead of promising a pane',()=>{
  const relation=vi.fn((_placement:'adjacent'|'float')=>false)
  const ui=render(<NativeWorkspaceTools openRelations={relation} openBrowser={()=>false}/>)
  fireEvent.click(ui.getByRole('button',{name:'浮动查看关系'}))
  expect(relation).toHaveBeenCalledWith('float')
  expect(ui.getByRole('alert').textContent).toContain('无法打开关系工作区')
 })
})
