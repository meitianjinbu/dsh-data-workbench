// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render} from '@testing-library/react'
import {EmbeddedContractEditor} from '../src/client/EmbeddedContractEditor.tsx'
import {editorEndpoint} from '../src/client/editor-endpoint.ts'
afterEach(cleanup)
const url='https://editor.example/bridge.html',origin=new URL(url).origin
const base={kind:'DataContract',id:'c',version:'1',apiVersion:'v3.2.0',status:'active'}
const raw=JSON.stringify(base)
describe('dedicated editor deployment',()=>{
 it('fails closed for unconfigured, same-origin and unsafe endpoint values',()=>{
  for(const v of [undefined,'http://editor.example/bridge.html','https://dsh.example/bridge.html','https://user:pass@editor.example/','https://editor.example/?x=1','https://editor.example/#x'])expect(editorEndpoint(v,'https://dsh.example')).toBeUndefined()
  expect(editorEndpoint(url,'https://dsh.example')?.href).toBe(url)
 })
 it('only accepts matching frame candidate and applies after explicit review',()=>{
  const apply=vi.fn(),close=vi.fn()
  const ui=render(<EmbeddedContractEditor url={url} base={base} observed={raw} current={raw} onApply={apply} onClose={close}/>)
  const frame=ui.getByTitle('Data Contract Editor 专业编辑工作区') as HTMLIFrameElement
  const source=frame.contentWindow!
  const post=vi.spyOn(source,'postMessage').mockImplementation(()=>{})
  function send(data:unknown,eventOrigin=origin){fireEvent(window,new MessageEvent('message',{origin:eventOrigin,source,data}))}
  send({kind:'dataos-editor-ready-v1'},'https://wrong.example')
  expect(post).not.toHaveBeenCalled()
  send({kind:'dataos-editor-ready-v1'})
  const message=post.mock.calls[0]?.[0] as {channel:string;snapshot:string;documentJson:string}
  expect(message.documentJson).toBe(raw)
  const next={...base,description:'updated'}
  send({kind:'dataos-editor-candidate-v1',channel:message.channel,snapshot:message.snapshot,documentJson:JSON.stringify(next)})
  expect(apply).not.toHaveBeenCalled()
  fireEvent.click(ui.getByRole('button',{name:'应用到 DataOS 草稿'}))
  expect(JSON.parse(apply.mock.calls[0]?.[0] as string)).toEqual(next)
  fireEvent.click(ui.getByRole('button',{name:'关闭专业编辑器'}))
  expect(close).not.toHaveBeenCalled()
  fireEvent.click(ui.getByRole('button',{name:'确认关闭'}))
  expect(close).toHaveBeenCalledOnce()
 })
})
