// @vitest-environment jsdom
import {afterEach,it,expect} from 'vitest'
import {act,cleanup,fireEvent,render,waitFor} from '@testing-library/react'
import {shareAuthorizedRoster} from '../src/client/shared-session-work.ts'
import {decodeProfessionalWork,professionalReference,professionalFocus} from '../src/professional-work.ts'
import {ProfessionalWork,useProfessionalWork} from '../src/client/ProfessionalWork.tsx'
import type {ProfessionalWorkItem,ProfessionalWorkFrame} from '../src/types.ts'
afterEach(cleanup)
const item:ProfessionalWorkItem={projectId:'second',demandId:'d1',title:'订单交付',aggregateRevision:8,agreementHash:'a'.repeat(64),subjectHash:'b'.repeat(64),componentId:'orders',componentType:'DATASET',workScope:'DEVELOPMENT',action:'CREATE',ownerRole:'DATA_DEVELOPER',state:'INVALIDATED',specificationJson:'{"name":"订单明细"}',developmentInputJson:null,dependencyIds:[],authorized:false}
const work=(frame:ProfessionalWorkFrame)=>({frame,seen:true,occurrences:new Map(),refresh:()=>{}})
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
it('keeps a distinct managed page per authorized DockKit tab and disposes pages when its grant changes',async()=>{
 const platformTargets:NonNullable<ProfessionalWorkItem['platformTargets']>=[{id:'dw',platform:'DATAWORKS',label:'DataWorks 开发',url:'https://dw.test/project'},{id:'flink',platform:'FLINK',label:'Flink 开发',url:'https://flink.test/project'}]
 const frame:ProfessionalWorkFrame={status:'available',items:[{...item,platformTargets}],hasMore:false}
 const closed:string[]=[]
 const openPlatform:import('../src/client/PlatformPage.tsx').OpenPlatformPage=url=>{
  const state={target:undefined,address:'empty' as const,loading:false,canGoBack:false,canGoForward:false,error:undefined,sandboxEnabled:undefined}
  return {getSnapshot:()=>state,subscribe:()=>()=>{},mount:id=>{const element=document.createElement('iframe');element.src=url;document.getElementById(id)!.append(element);return()=>element.remove()},reload:()=>{},close:async()=>{closed.push(url)}}
 }
 const verifyPlatform=async()=>true
 const ui=render(<ProfessionalWork work={work(frame)} openPlatform={openPlatform} verifyPlatform={verifyPlatform}/>)
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 fireEvent.click(ui.getByRole('button',{name:'打开 DataWorks 开发'}))
 const desk=ui.getByRole('region',{name:'组件交付工作区'})
 await waitFor(()=>expect(desk.querySelector('iframe')).toBeTruthy())
 const dw=desk.querySelector('iframe')
 expect(dw?.src).toBe(platformTargets[0]!.url)
 fireEvent.click(ui.getByRole('button',{name:'打开 DataWorks 开发'}))
 expect(desk.querySelectorAll('iframe')).toHaveLength(1)
 fireEvent.click(ui.getByRole('button',{name:'打开 Flink 开发'}))
 await waitFor(()=>expect(desk.querySelectorAll('iframe')).toHaveLength(2))
 expect(desk.querySelector('iframe')).toBe(dw)
 // Re-observing the same granted handoff updates its state without remounting
 // professional tools; a changed grant below still disposes them.
 const observed={...item,state:'REHANDED_OFF' as const,aggregateRevision:9,platformTargets:platformTargets.map(target=>({...target}))}
 ui.rerender(<ProfessionalWork work={work({status:'available',items:[observed],hasMore:false})} openPlatform={openPlatform} verifyPlatform={verifyPlatform}/>)
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBe(desk)
 expect(desk.querySelectorAll('iframe')).toHaveLength(2)
 expect(desk.querySelector('iframe')).toBe(dw)
 expect(ui.getByText(/已有重新交接记录/)).toBeTruthy()
 expect(closed).toEqual([])
 ui.rerender(<ProfessionalWork work={work({status:'available',items:[item],hasMore:false})} openPlatform={openPlatform} verifyPlatform={verifyPlatform}/>)
 expect(desk.querySelectorAll('iframe')).toHaveLength(0)
 expect(closed.sort()).toEqual(platformTargets.map(t=>t.url).sort())
 expect(ui.queryByRole('button',{name:'打开 DataWorks 开发'})).toBeNull()
})

it('keeps the selected work mounted while entering and leaving immersive presentation and releases it on withdrawal',()=>{
 const changes:boolean[]=[]
 const focus=(v:boolean)=>changes.push(v)
 const frame:ProfessionalWorkFrame={status:'available',items:[item],hasMore:false}
 const ui=render(<ProfessionalWork work={work(frame)} onImmersiveChange={focus}/>)
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 const desk=ui.getByRole('region',{name:'组件交付工作区'})
 fireEvent.click(ui.getByRole('button',{name:'聚焦工作区'}))
 expect(ui.getByRole('button',{name:'退出沉浸'})).toBeTruthy()
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBe(desk)
 expect(changes.at(-1)).toBe(true)
 fireEvent.click(ui.getByRole('button',{name:'退出沉浸'}))
 expect(changes.at(-1)).toBe(false)
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBe(desk)
 fireEvent.click(ui.getByRole('button',{name:'聚焦工作区'}))
 ui.rerender(<ProfessionalWork work={work({status:'unavailable'})} onImmersiveChange={focus}/>)
 expect(changes.at(-1)).toBe(false)
 expect(ui.queryByRole('region',{name:'组件交付工作区'})).toBeNull()
})
it('renders bound formal obligations as reviewable input rather than a default JSON tree',()=>{
 const ref=(kind:string,id:string)=>({kind,id,revision:1})
 const formalItem={...item,componentType:'METRIC',workScope:'DATA',state:'HANDED_OFF' as const}
 const handoff=JSON.stringify([formalItem.demandId,formalItem.agreementHash,formalItem.componentId])
 const input={id:'development:'+handoff,tenantId:'t',revision:1,demandId:item.demandId,agreementRef:ref('Agreement','agreement'),handoffId:handoff,intentRef:ref('BusinessIntent','intent'),semanticRef:ref('SemanticSpecification','sem'),proposalRef:ref('SolutionProposal','proposal'),bindings:[],obligations:[{id:'o1',subjectRef:ref('DeliveryComponent',item.componentId),assertion:'订单时效验收',methodRef:'query-lag',expected:5,requiredBefore:'ACCEPTANCE',critical:true,ownerRole:item.ownerRole}],deferredIssueIds:[],evidenceRefs:[],decisionRefs:[],componentId:item.componentId,componentRevision:1,target:'DATA',specification:{type:'METRIC',semanticRef:'sem',grain:'minute',calculation:'lag',exceptions:'missing time'},dependencyIds:[]}
 const frame:ProfessionalWorkFrame={status:'available',items:[{...formalItem,developmentInputJson:JSON.stringify(input)}],hasMore:false}
 const ui=render(<ProfessionalWork work={work(frame)}/>)
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 fireEvent.click(ui.getByRole('button',{name:'研发输入'}))
 const region=ui.getByRole('region',{name:'正式研发输入'})
 expect(region.textContent).toContain('订单时效验收')
 expect(region.textContent).toContain('契约要求，不代表已经验证或通过。')
 expect(region.querySelector('details:last-child')?.hasAttribute('open')).toBe(false)
})

it('opens the operations readiness tab for an authorized operator, not a development-first workspace',()=>{
 const ref=(kind:string,id:string)=>({kind,id,revision:2})
 const ops={...item,ownerRole:'DATA_OPS',componentType:'METRIC',workScope:'FULFILLMENT',state:'HANDED_OFF' as const}
 const handoff=JSON.stringify([ops.demandId,ops.agreementHash,ops.componentId])
 const input={id:'development:'+handoff,tenantId:'t',revision:2,demandId:ops.demandId,agreementRef:ref('Agreement','agreement'),handoffId:handoff,intentRef:ref('BusinessIntent','i'),semanticRef:ref('SemanticSpecification','s'),proposalRef:ref('SolutionProposal','p'),bindings:[],obligations:[{id:'operate',subjectRef:ref('DeliveryComponent',ops.componentId),assertion:'告警通知去重核查',methodRef:'fixture:dedup-check',expected:{maxDuplicates:0},requiredBefore:'OPERATE',critical:true,ownerRole:'DATA_OPS'},{id:'accept',subjectRef:ref('DeliveryComponent',ops.componentId),assertion:'通知范围独立验收',methodRef:'fixture:acceptance',expected:true,requiredBefore:'ACCEPTANCE',critical:true,ownerRole:'DATA_BP'}],deferredIssueIds:[],evidenceRefs:[],decisionRefs:[],componentId:ops.componentId,componentRevision:2,target:'FULFILLMENT',specification:{type:'METRIC'},dependencyIds:[]}
 const current={...ops,developmentInputJson:JSON.stringify(input)}
 const ui=render(<ProfessionalWork work={work({status:'available',items:[current],hasMore:false})}/>)
 expect(ui.getByRole('heading',{name:'运维交接'})).toBeTruthy()
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 expect(ui.getByRole('tab',{name:'运行前核查'})).toBeTruthy()
 const region=ui.getByRole('region',{name:'运行前核查'})
 expect(region.textContent).toContain('告警通知去重核查')
 expect(region.textContent).toContain('待核验')
 expect(region.textContent).toContain('未接入运行观测')
 expect(ui.queryByRole('button',{name:'研发输入'})).toBeNull()
 fireEvent.click(ui.getByRole('button',{name:'定位义务：告警通知去重核查'}))
 const formal=ui.getByRole('region',{name:'正式运维输入'})
 const target=formal.querySelector('details[data-obligation-id="operate"]') as HTMLDetailsElement
 expect(target.open).toBe(true)
 expect(document.activeElement).toBe(target.querySelector('summary'))
 expect(formal.querySelectorAll('details[data-obligation-id][open]')).toHaveLength(1)
 fireEvent.click(ui.getByRole('button',{name:'运行前核查'}))
 fireEvent.click(ui.getByRole('button',{name:'定位义务：告警通知去重核查'}))
 expect(ui.getAllByRole('tab',{name:/运维输入/})).toHaveLength(1)
 expect(document.activeElement).toBe(target.querySelector('summary'))
 fireEvent.click(ui.getByRole('button',{name:'运行前核查'}))
 fireEvent.click(ui.getByRole('button',{name:'定位义务：通知范围独立验收'}))
 const prerequisite=formal.querySelector('details[data-obligation-id="accept"]') as HTMLDetailsElement
 expect(prerequisite.open).toBe(true)
 expect(prerequisite.dataset.obligationFocus).toBe('true')
 expect(target.dataset.obligationFocus).toBeUndefined()
 expect(document.activeElement).toBe(prerequisite.querySelector('summary'))
 ui.rerender(<ProfessionalWork work={work({status:'available',items:[{...current,state:'INVALIDATED'}],hasMore:false})}/>)
 fireEvent.click(ui.getByRole('button',{name:'运行前核查'}))
 expect(ui.getByRole('region',{name:'运行前核查'}).textContent).toContain('原交接已失效')
 expect(ui.queryByRole('button',{name:/执行|恢复确认/})).toBeNull()
})

it('shows an authorized empty professional inbox and receives the first assignment without a role switch',()=>{
 const ui=render(<ProfessionalWork work={work({status:'available',items:[],hasMore:false,eligibleRoles:['BI_OWNER']})}/>)
 expect(ui.getByText('当前没有已分配的交付组件')).toBeTruthy()
 expect(ui.getByText('BI 负责人')).toBeTruthy()
 expect(ui.queryByText('运维交接')).toBeNull()
 expect(ui.queryByRole('region',{name:'组件交付工作区'})).toBeNull()
 ui.rerender(<ProfessionalWork work={work({status:'available',items:[{...item,ownerRole:'BI_OWNER'}],hasMore:false})}/>)
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBeTruthy()
})

it('keeps an independent responsibility-first workspace for the data owner from an empty roster to assigned work',()=>{
 const owner={...item,ownerRole:'DATA_OWNER',componentType:'METRIC',workScope:'DATA',state:'HANDED_OFF' as const}
 const ref=(kind:string,id:string)=>({kind,id,revision:1})
 const handoff=JSON.stringify([owner.demandId,owner.agreementHash,owner.componentId])
 const obligation={id:'owner',subjectRef:ref('DeliveryComponent',owner.componentId),assertion:'数据访问范围核查',methodRef:'fixture:scope',expected:true,requiredBefore:'ACCEPTANCE',critical:true,ownerRole:'DATA_OWNER'}
 const prerequisite={...obligation,id:'bp',assertion:'业务口径独立验收',ownerRole:'DATA_BP'}
 const input={id:'development:'+handoff,tenantId:'t',revision:1,demandId:owner.demandId,agreementRef:ref('Agreement','a'),handoffId:handoff,intentRef:ref('BusinessIntent','i'),semanticRef:ref('SemanticSpecification','s'),proposalRef:ref('SolutionProposal','p'),bindings:[],obligations:[obligation,prerequisite],deferredIssueIds:[],evidenceRefs:[],decisionRefs:[],componentId:owner.componentId,componentRevision:1,target:'DATA',specification:{type:'METRIC'},dependencyIds:[]}
 const assigned={...owner,developmentInputJson:JSON.stringify(input)}
 const ui=render(<ProfessionalWork work={work({status:'available',items:[],hasMore:false,eligibleRoles:['DATA_OWNER']})}/>)
 expect(ui.getByRole('heading',{name:'数据责任工作'})).toBeTruthy()
 expect(ui.getByText('数据负责人')).toBeTruthy()
 expect(ui.queryByRole('region',{name:'组件交付工作区'})).toBeNull()
 ui.rerender(<ProfessionalWork work={work({status:'available',items:[assigned],hasMore:false})}/>)
 expect(ui.getByRole('heading',{name:'数据责任工作'})).toBeTruthy()
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 expect(ui.getByRole('tab',{name:'责任核查'})).toBeTruthy()
 const review=ui.getByRole('region',{name:'数据责任核查'})
 expect(review.textContent).toContain('契约义务 · 未核验')
 expect(review.querySelector('details')?.open).toBe(false)
 expect(ui.queryByRole('button',{name:/研发输入|运维输入|运行前核查|打开 DataWorks|打开 Flink/})).toBeNull()
 fireEvent.click(ui.getByRole('button',{name:'定位义务：数据访问范围核查'}))
 const formal=ui.getByRole('region',{name:'正式责任核查输入'})
 const located=formal.querySelector('details[data-obligation-id="owner"]') as HTMLDetailsElement
 expect(located.open).toBe(true)
 expect(document.activeElement).toBe(located.querySelector('summary'))
 expect(formal.textContent).toContain('契约要求，不代表已经验证或通过。')
 expect(ui.queryByRole('button',{name:/确认通过|执行核查|发布/})).toBeNull()
 ui.rerender(<ProfessionalWork work={work({status:'available',items:[{...assigned,state:'INVALIDATED',aggregateRevision:9}],hasMore:false})}/>)
 expect(ui.getByText(/交接已失效/)).toBeTruthy()
 expect(ui.getByRole('region',{name:'正式责任核查输入'})).toBe(formal)
 ui.rerender(<ProfessionalWork work={work({status:'unavailable'})}/>)
 expect(ui.queryByRole('region',{name:'组件交付工作区'})).toBeNull()
 expect(ui.queryByText('orders')).toBeNull()
})

it('releases old DockKit occurrences even when the same component is reassigned before React renders the intermediate empty roster',async()=>{
 const frame:ProfessionalWorkFrame={status:'available',items:[item],hasMore:false}
 let restore=()=>{}
 const change=new Promise<void>(resolve=>{restore=resolve})
 const follow=shareAuthorizedRoster<ProfessionalWorkFrame>(async function*(signal:AbortSignal):AsyncIterable<ProfessionalWorkFrame>{
  yield frame
  await change
  if(signal.aborted)return
  yield {status:'available',items:[],hasMore:false,eligibleRoles:['DATA_DEVELOPER']}
  yield frame
  await new Promise<void>(resolve=>{if(signal.aborted)resolve();else signal.addEventListener('abort',()=>resolve(),{once:true})})
 },decodeProfessionalWork,{status:'unavailable'})
 function View(){const work=useProfessionalWork(follow,true);return <ProfessionalWork work={work}/>}
 const ui=render(<View/>)
 await ui.findByText('orders')
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 const original=ui.getByRole('region',{name:'组件交付工作区'})
 fireEvent.click(ui.getByRole('button',{name:'查看交接证据'}))
 expect(original.querySelectorAll('[data-dockkit-tab]')).toHaveLength(2)
 await act(async()=>{restore();await change})
 await waitFor(()=>expect(ui.getByRole('region',{name:'组件交付工作区'})).not.toBe(original))
 expect(ui.getByRole('region',{name:'组件交付工作区'}).querySelectorAll('[data-dockkit-tab]')).toHaveLength(1)
})

it('keeps the selected DockKit desk while prioritizing and filtering invalidated work',()=>{
 const healthy={...item,componentId:'healthy',state:'HANDED_OFF' as const}
 const repaired={...item,componentId:'rehanded',state:'REHANDED_OFF' as const}
 const invalid={...item,componentId:'repair',state:'INVALIDATED' as const}
 const ui=render(<ProfessionalWork work={work({status:'available',items:[healthy,repaired,invalid],hasMore:false})}/>)
 const list=ui.getByRole('complementary',{name:'组件工作清单'})
 expect(list.querySelectorAll('button[data-work-item]')[0]?.textContent).toContain('repair')
 fireEvent.click(ui.getByRole('button',{name:/healthy/}))
 const desk=ui.getByRole('region',{name:'组件交付工作区'})
 fireEvent.click(ui.getByRole('button',{name:'查看交接证据'}))
 fireEvent.click(ui.getByRole('button',{name:'待修复 1'}))
 expect(ui.getByText('当前打开项不在筛选结果内。')).toBeTruthy()
 expect(list.querySelectorAll('button[data-work-item]')).toHaveLength(1)
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBe(desk)
 expect(desk.querySelectorAll('[data-dockkit-tab]')).toHaveLength(2)
 fireEvent.click(ui.getByRole('button',{name:'全部 3'}))
 expect(list.querySelectorAll('button[data-work-item]')).toHaveLength(3)
 expect(ui.queryByText('当前打开项不在筛选结果内。')).toBeNull()
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBe(desk)
})
it('locates the current professional role obligation from the spec into the exact bound input without duplicate tabs',()=>{
 const ref=(kind:string,id:string)=>({kind,id,revision:1})
 const dev={...item,componentType:'METRIC',workScope:'DATA',state:'HANDED_OFF' as const}
 const handoff=JSON.stringify([dev.demandId,dev.agreementHash,dev.componentId])
 const obligation={id:'o1',subjectRef:ref('DeliveryComponent',dev.componentId),assertion:'研发时效核查',methodRef:'fixture:lag',expected:5,requiredBefore:'ACCEPTANCE',critical:true,ownerRole:'DATA_DEVELOPER'}
 const other={...obligation,id:'o2',assertion:'BP 独立验收',ownerRole:'DATA_BP'}
 const input={id:'development:'+handoff,tenantId:'t',revision:1,demandId:dev.demandId,agreementRef:ref('Agreement','agreement'),handoffId:handoff,intentRef:ref('BusinessIntent','intent'),semanticRef:ref('SemanticSpecification','sem'),proposalRef:ref('SolutionProposal','proposal'),bindings:[],obligations:[obligation,other],deferredIssueIds:[],evidenceRefs:[],decisionRefs:[],componentId:dev.componentId,componentRevision:1,target:'DATA',specification:{type:'METRIC'},dependencyIds:[]}
 const bound={...dev,developmentInputJson:JSON.stringify(input)}
 const focus=professionalFocus(bound,professionalReference(bound),'input','o1')!
 expect(focus).toBeDefined()
 const frame:ProfessionalWorkFrame={status:'available',items:[{...bound,focusSuggestion:focus}],hasMore:false}
 const ui=render(<ProfessionalWork work={work(frame)}/>)
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 const review=ui.getByRole('region',{name:'研发核查'})
 expect(review.textContent).toContain('未核验')
 expect(review.querySelector('details')?.open).toBe(false)
 expect(ui.queryByRole('tab',{name:/研发输入/})).toBeNull()
 fireEvent.click(ui.getByRole('button',{name:'AI 建议：定位契约义务'}))
 const formal=ui.getByRole('region',{name:'正式研发输入'})
 const target=formal.querySelector('details[data-obligation-id="o1"]') as HTMLDetailsElement
 expect(target.open).toBe(true)
 expect(document.activeElement).toBe(target.querySelector('summary'))
 fireEvent.click(ui.getByRole('button',{name:'查看规格'}))
 fireEvent.click(ui.getByRole('button',{name:'定位义务：研发时效核查'}))
 expect(ui.getAllByRole('tab',{name:/研发输入/})).toHaveLength(1)
 expect(document.activeElement).toBe(target.querySelector('summary'))
 expect(ui.queryByRole('button',{name:/确认通过|执行核查/})).toBeNull()
 ui.rerender(<ProfessionalWork work={work({status:'available',items:[{...bound,aggregateRevision:bound.aggregateRevision+1,focusSuggestion:focus}],hasMore:false})}/>)
 expect(ui.queryByRole('button',{name:'AI 建议：定位契约义务'})).toBeNull()
})

it('switches between exact authorized components without losing the managed browser or floating evidence; closes only the requested desk',async()=>{
 const a={...item,componentId:'first',platformTargets:[{id:'dw',platform:'DATAWORKS' as const,label:'DataWorks first',url:'https://dw.test/first'}]}
 const b={...item,componentId:'second',platformTargets:[{id:'dw',platform:'DATAWORKS' as const,label:'DataWorks second',url:'https://dw.test/second'}]}
 const opened:string[]=[],closed:string[]=[]
 const openPlatform:import('../src/client/PlatformPage.tsx').OpenPlatformPage=url=>{
  opened.push(url)
  const state={target:undefined,address:'empty' as const,loading:false,canGoBack:false,canGoForward:false,error:undefined,sandboxEnabled:undefined}
  return {getSnapshot:()=>state,subscribe:()=>()=>{},mount:id=>{const element=document.createElement('iframe');element.src=url;document.getElementById(id)!.append(element);return()=>element.remove()},reload:()=>{},close:async()=>{closed.push(url)}}
 }
 const available=(items:ProfessionalWorkItem[])=>work({status:'available',items,hasMore:false})
 const verifyPlatform=async()=>true
 const ui=render(<ProfessionalWork work={available([a,b])} openPlatform={openPlatform} verifyPlatform={verifyPlatform}/>)
 const choose=(id:string)=>fireEvent.click([...ui.getByRole('complementary',{name:'组件工作清单'}).querySelectorAll<HTMLButtonElement>('button[data-work-item]')].find(row=>row.querySelector('strong')?.textContent===id)!)
 choose('first')
 const first=ui.getByRole('region',{name:'组件交付工作区'})
 fireEvent.click(ui.getByRole('button',{name:'打开 DataWorks first'}))
 await waitFor(()=>expect(first.querySelector('iframe')).toBeTruthy())
 fireEvent.click(ui.getByRole('button',{name:'退出沉浸'}))
 // Explicitly retain a floating evidence tool as well as the page.
 fireEvent.click(ui.getByRole('button',{name:'查看交接证据'}))
 fireEvent.contextMenu(ui.getByRole('tab',{name:/交接证据/}))
 fireEvent.click(ui.getByRole('menuitem',{name:'浮动证据窗'}))
 const browser=first.querySelector('iframe')
 expect(browser).toBeTruthy()
 choose('second')
 const second=ui.getByRole('region',{name:'组件交付工作区'})
 expect(second).not.toBe(first)
 expect(first.isConnected).toBe(true)
 expect(first.querySelector('iframe')).toBe(browser)
 expect(ui.queryByRole('tab',{name:/交接证据/})).toBeNull()
 expect(closed).toEqual([])
 fireEvent.click(ui.getByRole('button',{name:'打开 DataWorks second'}))
 await waitFor(()=>expect(second.querySelector('iframe')).toBeTruthy())
 fireEvent.click(ui.getByRole('button',{name:'退出沉浸'}))
 choose('first')
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBe(first)
 expect(first.querySelector('iframe')).toBe(browser)
 expect(first.querySelector('[data-dockkit-float]')).toBeTruthy()
 expect(opened).toEqual([a.platformTargets[0]!.url,b.platformTargets[0]!.url])
 // Closing a background desk must not dispose the active page.
 fireEvent.click(ui.getByRole('button',{name:'关闭工作区 second'}))
 expect(second.isConnected).toBe(false)
 expect(closed).toEqual([b.platformTargets[0]!.url])
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBe(first)
 ui.rerender(<ProfessionalWork work={available([b])} openPlatform={openPlatform} verifyPlatform={verifyPlatform}/>)
 expect(first.isConnected).toBe(false)
 expect(closed).toEqual([b.platformTargets[0]!.url,a.platformTargets[0]!.url])
 expect(ui.queryByRole('region',{name:'组件交付工作区'})).toBeNull()
})

it('limits resident component workspaces without silently discarding an unclosed desk, and closes inactive grants on withdrawal',()=>{
 const items=['one','two','three','four'].map(componentId=>({...item,componentId}))
 const frame=(rows:ProfessionalWorkItem[],sequence?:number)=>({frame:{status:'available',items:rows,hasMore:false} as ProfessionalWorkFrame,seen:true,occurrences:new Map(rows.map((row,i)=>[JSON.stringify([row.projectId,row.demandId,row.componentId,row.subjectHash]),{fingerprint:'test',sequence:row.componentId==='one'?sequence??1:i+2}])),refresh:()=>{}})
 const ui=render(<ProfessionalWork work={frame(items)}/>)
 const choose=(id:string)=>fireEvent.click([...ui.getByRole('complementary',{name:'组件工作清单'}).querySelectorAll<HTMLButtonElement>('button[data-work-item]')].find(row=>row.querySelector('strong')?.textContent===id)!)
 choose('one')
 const first=ui.getByRole('region',{name:'组件交付工作区'})
 choose('two');choose('three')
 const third=ui.getByRole('region',{name:'组件交付工作区'})
 choose('four')
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBe(third)
 expect(ui.getByText('已打开 3 个工作区，请先关闭一个。')).toBeTruthy()
 expect(first.isConnected).toBe(true)
 // Same identity can be re-granted within the same observation batch, but an
 // inactive occurrence must not silently reopen with either old or new tools.
 ui.rerender(<ProfessionalWork work={frame(items,10)}/>)
 expect(first.isConnected).toBe(false)
 expect(ui.queryByRole('button',{name:'关闭工作区 one'})).toBeNull()
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBe(third)
 choose('four')
 expect(ui.getByRole('region',{name:'组件交付工作区'})).not.toBe(third)
 expect(ui.queryByText('已打开 3 个工作区，请先关闭一个。',{exact:true})).toBeNull()
})

it('keeps same-named components from separate project/demand scopes distinguishable and independently closable',()=>{
 const first={...item,projectId:'north',demandId:'d-north'}
 const second={...item,projectId:'south',demandId:'d-south'}
 const ui=render(<ProfessionalWork work={work({status:'available',items:[first,second],hasMore:false})}/>)
 const choose=(project:string)=>fireEvent.click([...ui.getByRole('complementary',{name:'组件工作清单'}).querySelectorAll<HTMLButtonElement>('button[data-work-item]')].find(row=>row.textContent?.includes(project))!)
 choose('north')
 const north=ui.getByRole('region',{name:'组件交付工作区'})
 fireEvent.click(ui.getByRole('button',{name:'查看交接证据'}))
 choose('south')
 const south=ui.getByRole('region',{name:'组件交付工作区'})
 expect(south).not.toBe(north)
 expect(south.querySelectorAll('[data-dockkit-tab]')).toHaveLength(1)
 fireEvent.click(ui.getByRole('button',{name:'切换已打开工作区 orders · north / d-north'}))
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBe(north)
 expect(north.querySelectorAll('[data-dockkit-tab]')).toHaveLength(2)
 fireEvent.click(ui.getByRole('button',{name:'关闭工作区 orders · north / d-north'}))
 expect(north.isConnected).toBe(false)
 expect(ui.getByRole('region',{name:'组件交付工作区'})).toBe(south)
 expect(south.querySelectorAll('[data-dockkit-tab]')).toHaveLength(1)
})

it('delegates a natural-language review from the current component and waits for the Host advisory status',async()=>{
 const reference=professionalReference(item)!
 const ready={...item,review:{reference,status:'READY' as const,authorized:false as const}}
 const frame=(current:ProfessionalWorkItem):ProfessionalWorkFrame=>({status:'available',items:[current],hasMore:false})
 const sent:import('../src/types.ts').ProfessionalReviewRequest[]=[]
 const submitReview:import('../src/client/ProfessionalDelegation.tsx').SubmitProfessionalReview=async request=>{
  sent.push(request);return {status:'accepted',requestId:request.requestId,authorized:false}
 }
 const ui=render(<ProfessionalWork work={work(frame(ready))} submitReview={submitReview}/>)
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 fireEvent.click(ui.getByRole('button',{name:'委托 AI 核查'}))
 fireEvent.change(ui.getByLabelText('核查问题'),{target:{value:'哪些交接证据需要核查？'}})
 fireEvent.click(ui.getByRole('button',{name:'发送只读委托'}))
 await waitFor(()=>expect(sent).toHaveLength(1))
 expect(sent[0]).toMatchObject({question:'哪些交接证据需要核查？',reference})
 await waitFor(()=>expect(ui.getByText('AI 正在核查')).toBeTruthy())
 expect((ui.getByRole('button',{name:'委托 AI 核查'}) as HTMLButtonElement).disabled).toBe(true)
 const focus=professionalFocus(item,reference,'evidence')!
 const advised={...item,focusSuggestion:focus,review:{reference,status:'ADVISED' as const,requestId:sent[0]!.requestId,authorized:false as const}}
 ui.rerender(<ProfessionalWork work={work(frame(advised))} submitReview={submitReview}/>)
 await waitFor(()=>expect(ui.getByText('AI 已提出核查建议')).toBeTruthy())
 expect(ui.getByRole('button',{name:'AI 建议：查看交接证据'})).toBeTruthy()
 expect(ui.queryByText('交接依据')).toBeNull()
 fireEvent.click(ui.getByRole('button',{name:'AI 建议：查看交接证据'}))
 expect(ui.getByText('交接依据')).toBeTruthy()
 ui.rerender(<ProfessionalWork work={work(frame(item))} submitReview={submitReview}/>)
 expect(ui.queryByRole('region',{name:'AI 委托'})).toBeNull()
})

it('stops an exact delegated review without treating the receipt as stopped or exposing intermediate advice',async()=>{
 const reference=professionalReference(item)!,requestId='active-review'
 const frame=(status:import('../src/types.ts').ProfessionalReviewState['status'],focus=professionalFocus(item,reference,'evidence')!):ProfessionalWorkFrame=>({status:'available',items:[{...item,focusSuggestion:focus,review:{reference,status,requestId,authorized:false}}],hasMore:false})
 const stopped:import('../src/types.ts').ProfessionalReviewStopRequest[]=[]
 const submitReview:import('../src/client/ProfessionalDelegation.tsx').SubmitProfessionalReview=async()=>({status:'unavailable',authorized:false})
 const stopReview:import('../src/client/ProfessionalDelegation.tsx').StopProfessionalReview=async request=>{stopped.push(request);return {status:'accepted',requestId:request.requestId,authorized:false}}
 const ui=render(<ProfessionalWork work={work(frame('RUNNING'))} submitReview={submitReview} stopReview={stopReview}/>)
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 expect(ui.queryByRole('button',{name:'AI 建议：查看交接证据'})).toBeNull()
 fireEvent.click(ui.getByRole('button',{name:'停止核查'}))
 await waitFor(()=>expect(stopped).toEqual([{reference,requestId}]))
 await waitFor(()=>expect(ui.getByText('已请求停止，等待核查结束。')).toBeTruthy())
 expect(ui.queryByText('核查已停止')).toBeNull()
 ui.rerender(<ProfessionalWork work={work(frame('STOPPING'))} submitReview={submitReview} stopReview={stopReview}/>)
 expect(ui.getByText('正在停止核查')).toBeTruthy()
 expect((ui.getByRole('button',{name:'委托 AI 核查'}) as HTMLButtonElement).disabled).toBe(true)
 ui.rerender(<ProfessionalWork work={work(frame('STOPPED'))} submitReview={submitReview} stopReview={stopReview}/>)
 expect(ui.getByText('核查已停止')).toBeTruthy()
 expect((ui.getByRole('button',{name:'委托 AI 核查'}) as HTMLButtonElement).disabled).toBe(false)
 expect(ui.queryByRole('button',{name:'AI 建议：查看交接证据'})).toBeNull()
})

it('restores a durable unconfirmed result without replaying it and allows an explicit new review',async()=>{
 const reference=professionalReference(item)!
 const restored={...item,review:{reference,status:'UNKNOWN' as const,requestId:'previous-process',authorized:false as const}}
 const frame:ProfessionalWorkFrame={status:'available',items:[restored],hasMore:false}
 const submitted:import('../src/types.ts').ProfessionalReviewRequest[]=[]
 const submitReview:import('../src/client/ProfessionalDelegation.tsx').SubmitProfessionalReview=async request=>{
  submitted.push(request);return {status:'accepted',requestId:request.requestId,authorized:false}
 }
 const ui=render(<ProfessionalWork work={work(frame)} submitReview={submitReview}/>)
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 expect(ui.getByText('上次核查结果未确认 · 可重新委托')).toBeTruthy()
 expect(ui.queryByRole('button',{name:'停止核查'})).toBeNull()
 expect(submitted).toHaveLength(0)
 fireEvent.click(ui.getByRole('button',{name:'委托 AI 核查'}))
 fireEvent.change(ui.getByLabelText('核查问题'),{target:{value:'重新核查当前证据'}})
 fireEvent.click(ui.getByRole('button',{name:'发送只读委托'}))
 await waitFor(()=>expect(submitted).toHaveLength(1))
 expect(submitted[0]).toMatchObject({reference,question:'重新核查当前证据'})
 expect(submitted[0]!.requestId).not.toBe('previous-process')
})

it('does not launch or reload a managed platform page until a fresh exact grant succeeds',async()=>{
 const granted={...item,platformTargets:[{id:'dw',platform:'DATAWORKS' as const,label:'DataWorks 开发',url:'https://dw.test/project'}]}
 const frame:ProfessionalWorkFrame={status:'available',items:[granted],hasMore:false}
 const attempts:Array<{resolve:(value:boolean)=>void;signal:AbortSignal}>=[]
 const openCalls:string[]=[],closed:string[]=[],reloads:string[]=[]
 const verifyPlatform=(_item:ProfessionalWorkItem,_target:NonNullable<ProfessionalWorkItem['platformTargets']>[number],signal:AbortSignal)=>new Promise<boolean>(resolve=>attempts.push({resolve,signal}))
 const openPlatform:import('../src/client/PlatformPage.tsx').OpenPlatformPage=url=>{
  openCalls.push(url)
  const state={target:undefined,address:'empty' as const,loading:false,canGoBack:false,canGoForward:false,error:undefined,sandboxEnabled:undefined}
  return {getSnapshot:()=>state,subscribe:()=>()=>{},mount:()=>()=>{},reload:()=>{reloads.push(url)},close:async()=>{closed.push(url)}}
 }
 const ui=render(<ProfessionalWork work={work(frame)} openPlatform={openPlatform} verifyPlatform={verifyPlatform}/>)
 fireEvent.click(ui.getByRole('button',{name:/orders/}))
 fireEvent.click(ui.getByRole('button',{name:'打开 DataWorks 开发'}))
 expect(openCalls).toEqual([])
 expect(attempts).toHaveLength(1)
 await act(async()=>attempts[0]!.resolve(false))
 expect(ui.getByText('平台入口授权已变化或不可用。')).toBeTruthy()
 expect(openCalls).toEqual([])
 fireEvent.click(ui.getByRole('button',{name:'重新核对入口'}))
 await act(async()=>attempts[1]!.resolve(true))
 expect(openCalls).toEqual(['https://dw.test/project'])
 fireEvent.click(ui.getByRole('button',{name:'重新加载入口'}))
 expect(reloads).toEqual([])
 await act(async()=>attempts[2]!.resolve(false))
 expect(reloads).toEqual([])
 expect(closed).toEqual(openCalls)
 expect(ui.getByText('平台入口授权已变化或不可用。')).toBeTruthy()
 fireEvent.click(ui.getByRole('button',{name:'重新核对入口'}))
 ui.rerender(<ProfessionalWork work={work({status:'unavailable'})} openPlatform={openPlatform} verifyPlatform={verifyPlatform}/>)
 expect(attempts[3]!.signal.aborted).toBe(true)
 await act(async()=>attempts[3]!.resolve(true))
 expect(openCalls).toHaveLength(1)
})
