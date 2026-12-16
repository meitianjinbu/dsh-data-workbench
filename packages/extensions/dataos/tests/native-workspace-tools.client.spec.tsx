// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render} from '@testing-library/react'
import {NativeWorkspaceTools} from '../src/client/NativeWorkspaceTools.tsx'
afterEach(cleanup)
describe('native workbench launch controls',()=>{
 it('opens a native relationship pane and only launches user-confirmed HTTPS links',()=>{
  const relation=vi.fn(()=>true),browser=vi.fn((_url:string)=>true)
  const ui=render(<NativeWorkspaceTools openRelations={relation} openBrowser={browser}/>)
  fireEvent.click(ui.getByRole('button',{name:'并排查看关系'}))
  expect(relation).toHaveBeenCalledTimes(1)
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
})
