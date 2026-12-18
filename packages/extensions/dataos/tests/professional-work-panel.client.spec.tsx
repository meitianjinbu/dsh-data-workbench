// @vitest-environment jsdom
import {afterEach,it,expect} from 'vitest'
import {cleanup,fireEvent,render} from '@testing-library/react'
import {ProfessionalWork} from '../src/client/ProfessionalWork.tsx'
import type {ProfessionalWorkItem,ProfessionalWorkFrame} from '../src/types.ts'
afterEach(cleanup)
const item:ProfessionalWorkItem={projectId:'second',demandId:'d1',title:'订单交付',aggregateRevision:8,agreementHash:'a'.repeat(64),subjectHash:'b'.repeat(64),componentId:'orders',componentType:'DATASET',workScope:'DEVELOPMENT',action:'CREATE',ownerRole:'DATA_DEVELOPER',state:'INVALIDATED',specificationJson:'{"name":"订单明细"}',developmentInputJson:null,dependencyIds:[],authorized:false}
const work=(frame:ProfessionalWorkFrame)=>({frame,seen:true,refresh:()=>{}})
it('uses actual DockKit tools for an authorized component; closes floats and clears work on withdrawal',()=>{
 const frame:ProfessionalWorkFrame={status:'available',items:[item],hasMore:false}
 const ui=render(<ProfessionalWork work={work(frame)}/>)
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 const desk=ui.getByRole('region',{name:'组件交付工作区'})
 expect(desk.querySelectorAll('[data-dockkit-tab]')).toHaveLength(1)
 expect(ui.getByText(/交接已失效/)).toBeTruthy()
 expect((ui.getByRole('button',{name:'研发输入'}) as HTMLButtonElement).disabled).toBe(true)
 fireEvent.click(ui.getByRole('button',{name:'查看交接证据'}))
 expect(desk.querySelectorAll('[data-dockkit-tab]')).toHaveLength(2)
 expect(ui.getByText('交接依据')).toBeTruthy()
 fireEvent.click(ui.getByRole('button',{name:'查看交接证据'}))
 expect(desk.querySelectorAll('[data-dockkit-tab]')).toHaveLength(2)
 fireEvent.contextMenu(ui.getByRole('tab',{name:/交接证据/}))
 fireEvent.click(ui.getByRole('menuitem',{name:'浮动证据窗'}))
 expect(desk.querySelectorAll('[data-dockkit-float]')).toHaveLength(1)
 ui.rerender(<ProfessionalWork work={work({status:'unavailable'})}/>)
 expect(ui.queryByRole('region',{name:'组件交付工作区'})).toBeNull()
 expect(ui.queryByText('orders')).toBeNull()
 expect(ui.getByText('专业交付权限不可用。')).toBeTruthy()
})
