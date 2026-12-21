// @vitest-environment jsdom
import {afterEach,it,expect,vi} from 'vitest'
import {act,cleanup,fireEvent,render} from '@testing-library/react'
import {useContext} from 'react'
import {CollaborationHeaderSession} from '../src/client/WorkScope.tsx'
import {CollaborationWorkspace} from '../src/client/CollaborationWorkspace.tsx'
import type {AssignedWork,WorkListFrame} from '../src/types.ts'
afterEach(cleanup)
const work:AssignedWork={demandId:'d',projectId:'p',sessionId:'s',revision:4,status:'ANALYZING',title:'Renewal'}
const frame={status:'available',items:[work],hasMore:false,analysis:{demandId:'d',projectId:'p',sessionId:'s',revision:4,intent:{goal:'Monthly review',revision:1,scenarios:['Dashboard']},issues:[{id:'scope',question:'Which grain?',status:'OPEN',stale:false,evidence:[],hasMoreEvidence:false}],collaboration:[],hasMore:false,authorized:false}} satisfies WorkListFrame
const follow=async function*(_id:string,signal:AbortSignal){yield frame;await new Promise<void>(resolve=>{if(signal.aborted)resolve();else signal.addEventListener('abort',()=>resolve(),{once:true})})}
it('makes exact authorized work primary; quote opens the resident execution pane without sending or remounting',async()=>{
 const insert=vi.fn(()=>true),exit=vi.fn()
 const ui=render(<CollaborationWorkspace sessionId="s" work={work} followAnalysis={follow} insertQuote={insert} returnToWork={exit}><textarea aria-label="Native draft" defaultValue="keep this"/></CollaborationWorkspace>)
 await ui.findByText('Monthly review')
 const carrier=ui.getByLabelText('AI 协作工作台')
 const native=ui.getByLabelText('Native draft') as HTMLTextAreaElement
 expect(carrier.dataset.dataosCollaborationMode).toBe('domain')
 expect(native.closest('[data-dataos-execution-pane]')?.hasAttribute('hidden')).toBe(true)
 fireEvent.click(ui.getByRole('button',{name:'引用此问题到 AI 会话'}))
 await ui.findByText('已将调查引用加入当前 AI 会话草稿；尚未发送。')
 expect(insert).toHaveBeenCalledTimes(1)
 expect(insert).toHaveBeenCalledWith(expect.stringContaining('DataOSAnalysisReference'),expect.objectContaining({label:'问题 · r4',body:'Which grain?'}))
 expect(carrier.dataset.dataosCollaborationMode).toBe('split')
 expect(native.closest('[data-dataos-execution-pane]')?.hasAttribute('hidden')).toBe(false)
 fireEvent.click(ui.getByRole('button',{name:'专注 AI 执行'}))
 expect(carrier.dataset.dataosCollaborationMode).toBe('execution')
 expect(ui.getByRole('button',{name:'返回需求工作区'})).toBeTruthy()
 fireEvent.click(ui.getByRole('button',{name:'调查工作台'}))
 expect(ui.getByLabelText('Native draft')).toBe(native)
 expect(native.value).toBe('keep this')
 fireEvent.click(ui.getByRole('button',{name:'返回需求工作区'}))
 expect(exit).toHaveBeenCalledWith(work)
})
it('does not leak domain data into unrelated or revoked sessions; preserves the native child',async()=>{
 const insert=vi.fn(()=>true)
 const native=<textarea aria-label="Native draft"/>
 const props={followAnalysis:follow,insertQuote:insert,returnToWork:vi.fn()}
 const ui=render(<CollaborationWorkspace {...props} sessionId="s" work={work}>{native}</CollaborationWorkspace>)
 await ui.findByText('Monthly review')
 const original=ui.getByLabelText('Native draft')
 ui.rerender(<CollaborationWorkspace {...props} sessionId="other" work={work}>{native}</CollaborationWorkspace>)
 expect(ui.queryByLabelText('AI 协作工作台')).toBeNull()
 expect(ui.queryByText('Monthly review')).toBeNull()
 expect(ui.getByLabelText('Native draft')).toBe(original)
 expect(original.closest('[data-dataos-execution-pane]')?.hasAttribute('hidden')).toBe(false)
 ui.rerender(<CollaborationWorkspace {...props} sessionId="s" work={work}>{native}</CollaborationWorkspace>)
 await ui.findByText('Monthly review')
 await act(async()=>ui.rerender(<CollaborationWorkspace {...props} sessionId="s" work={undefined}>{native}</CollaborationWorkspace>))
 expect(ui.queryByText('Monthly review')).toBeNull()
 expect(insert).not.toHaveBeenCalled()
})
it('a current actionable native request reveals execution even when investigation was selected',async()=>{
 const props={sessionId:'s',work,followAnalysis:follow,insertQuote:vi.fn(()=>true),returnToWork:vi.fn()}
 const ui=render(<CollaborationWorkspace {...props}><textarea aria-label="Native draft"/></CollaborationWorkspace>)
 await ui.findByText('Monthly review')
 ui.rerender(<CollaborationWorkspace {...props} pending={{sessionId:'s',key:'approval',answerable:true}}><textarea aria-label="Native draft"/></CollaborationWorkspace>)
 expect(ui.getByLabelText('AI 协作工作台').dataset.dataosCollaborationMode).toBe('split')
 expect(ui.getByRole('button',{name:'调查工作台'}).hasAttribute('disabled')).toBe(true)
 ui.rerender(<CollaborationWorkspace {...props} pending={{sessionId:'other',key:'approval',answerable:true}}><textarea aria-label="Native draft"/></CollaborationWorkspace>)
 expect(ui.getByLabelText('AI 协作工作台').dataset.dataosCollaborationMode).toBe('domain')
})


it('shares the exact Session with resident header navigation and clears it on loss of work',async()=>{
 const Child=()=>{const session=useContext(CollaborationHeaderSession);return <div data-testid="header-owner">{session??'native'}</div>}
 const props={sessionId:'s',followAnalysis:follow,insertQuote:vi.fn(()=>true),returnToWork:vi.fn()}
 const ui=render(<CollaborationWorkspace {...props} work={work}><Child/></CollaborationWorkspace>)
 await ui.findByText('Monthly review')
 expect(ui.getByTestId('header-owner').textContent).toBe('s')
 ui.rerender(<CollaborationWorkspace {...props} work={undefined}><Child/></CollaborationWorkspace>)
 expect(ui.getByTestId('header-owner').textContent).toBe('native')
})

it('refreshes the receipt fact in the bound collaboration without recreating the native draft',async()=>{
 const pendingWork={...work,resumePending:true as const}
 let observed:WorkListFrame={...frame,items:[pendingWork],analysis:{...frame.analysis,execution:{agent:'unavailable',resume:'pending'}}}
 const followAnalysis=async function*(_sessionId:string,signal:AbortSignal){
  yield observed
  await new Promise<void>(resolve=>{if(signal.aborted)resolve();else signal.addEventListener('abort',()=>resolve(),{once:true})})
 }
 const props={sessionId:'s',followAnalysis,insertQuote:vi.fn(()=>true),returnToWork:vi.fn()}
 const native=<textarea aria-label="Native draft" defaultValue="keep this"/>
 const ui=render(<CollaborationWorkspace {...props} work={pendingWork}>{native}</CollaborationWorkspace>)
 await ui.findByText('协作答复待 AI 接续')
 fireEvent.click(ui.getByRole('button',{name:'协同执行'}))
 const draft=ui.getByRole('textbox',{name:'Native draft'})
 if(!(draft instanceof HTMLTextAreaElement))throw new Error('Expected native textarea')
 fireEvent.change(draft,{target:{value:'unsent handoff context'}})
 observed={...frame,analysis:{...frame.analysis,execution:{agent:'unavailable',resume:'empty'}}}
 ui.rerender(<CollaborationWorkspace {...props} work={work}>{native}</CollaborationWorkspace>)
 await ui.findByText('无待恢复事件')
 expect(ui.getByRole('textbox',{name:'Native draft'})).toBe(draft)
 expect(draft.value).toBe('unsent handoff context')
 expect(ui.getByLabelText('AI 协作工作台').dataset.dataosCollaborationMode).toBe('split')
 expect(ui.queryByText('协作答复待 AI 接续')).toBeNull()
})
