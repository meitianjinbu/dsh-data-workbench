// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,render} from '@testing-library/react'
import {WorkHeroPresentation} from '../src/client/WorkHeroPresentation.tsx'
import {GovernanceEvidenceContext} from '../src/client/GovernanceEvidenceContext.ts'
import type {AssignedWork} from '../src/types.ts'
afterEach(cleanup)
const work:AssignedWork={demandId:'d',projectId:'p',sessionId:'s',revision:9,status:'HANDED_OFF',title:'订单需求'}
const context={work,locate:vi.fn()}
const base={sessionId:'s',occurrence:'main' as const,workspaceReady:true,controls:<button>Native environment</button>,children:<div>Default brand</div>}
it('replaces visible blank-session chrome only for exact main work; keeps native environment reachable',()=>{
 const ui=render(<GovernanceEvidenceContext.Provider value={context}><WorkHeroPresentation {...base}/></GovernanceEvidenceContext.Provider>)
 expect(ui.getByRole('region',{name:'AI 委托准备'})).toBeTruthy()
 expect(ui.queryByText('Default brand')).toBeNull()
 expect(ui.getByText('执行环境').closest('details')?.open).toBe(false)
 expect(ui.getByText('Native environment')).toBeTruthy()
 ui.rerender(<GovernanceEvidenceContext.Provider value={context}><WorkHeroPresentation {...base} workspaceReady={false}/></GovernanceEvidenceContext.Provider>)
 expect(ui.getByText('请先选择执行环境。')).toBeTruthy()
 expect(ui.getByText('Native environment').closest('details')).toBeNull()
})
it('leaves unbound, embedded and wrong-session native presentation unchanged',()=>{
 const ui=render(<WorkHeroPresentation {...base}/>)
 expect(ui.getByText('Default brand')).toBeTruthy()
 expect(ui.queryByRole('region',{name:'AI 委托准备'})).toBeNull()
 ui.rerender(<GovernanceEvidenceContext.Provider value={context}><WorkHeroPresentation {...base} sessionId="other"/></GovernanceEvidenceContext.Provider>)
 expect(ui.getByText('Default brand')).toBeTruthy()
 ui.rerender(<GovernanceEvidenceContext.Provider value={context}><WorkHeroPresentation {...base} occurrence="embedded"/></GovernanceEvidenceContext.Provider>)
 expect(ui.getByText('Default brand')).toBeTruthy()
})
