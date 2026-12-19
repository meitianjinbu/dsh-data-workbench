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
it('keeps a distinct managed page per authorized DockKit tab and disposes pages when its grant changes',()=>{
 const platformTargets:NonNullable<ProfessionalWorkItem['platformTargets']>=[{id:'dw',platform:'DATAWORKS',label:'DataWorks 开发',url:'https://dw.test/project'},{id:'flink',platform:'FLINK',label:'Flink 开发',url:'https://flink.test/project'}]
 const frame:ProfessionalWorkFrame={status:'available',items:[{...item,platformTargets}],hasMore:false}
 const closed:string[]=[]
 const openPlatform:import('../src/client/PlatformPage.tsx').OpenPlatformPage=url=>{
  const state={target:undefined,address:'empty' as const,loading:false,canGoBack:false,canGoForward:false,error:undefined,sandboxEnabled:undefined}
  return {getSnapshot:()=>state,subscribe:()=>()=>{},mount:id=>{const element=document.createElement('iframe');element.src=url;document.getElementById(id)!.append(element);return()=>element.remove()},reload:()=>{},close:async()=>{closed.push(url)}}
 }
 const ui=render(<ProfessionalWork work={work(frame)} openPlatform={openPlatform}/>)
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 fireEvent.click(ui.getByRole('button',{name:'打开 DataWorks 开发'}))
 const desk=ui.getByRole('region',{name:'组件交付工作区'})
 const dw=desk.querySelector('iframe')
 expect(dw?.src).toBe(platformTargets[0]!.url)
 fireEvent.click(ui.getByRole('button',{name:'打开 DataWorks 开发'}))
 expect(desk.querySelectorAll('iframe')).toHaveLength(1)
 fireEvent.click(ui.getByRole('button',{name:'打开 Flink 开发'}))
 expect(desk.querySelectorAll('iframe')).toHaveLength(2)
 expect(desk.querySelector('iframe')).toBe(dw)
 ui.rerender(<ProfessionalWork work={work({status:'available',items:[item],hasMore:false})} openPlatform={openPlatform}/>)
 expect(desk.querySelectorAll('iframe')).toHaveLength(0)
 expect(closed.sort()).toEqual(platformTargets.map(t=>t.url).sort())
 expect(ui.queryByRole('button',{name:'打开 DataWorks 开发'})).toBeNull()
})
