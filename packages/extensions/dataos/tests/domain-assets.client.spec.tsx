// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,within} from '@testing-library/react'
import {DomainAssets} from '../src/client/DomainAssets.tsx'
import type {AuthorizedFollower} from '../src/client/authorized-work-stream.ts'
import type {OwnedAssetFrame,OwnedAssetQuery,OwnedAssetRef} from '../src/types.ts'

afterEach(cleanup)
const product:OwnedAssetRef={kind:'DataProduct',domainId:'sales',id:'renewal',version:'1.0.0',contentHash:'a'.repeat(64)}
const draft:OwnedAssetRef={...product,version:'2.0.0',contentHash:'b'.repeat(64)}
const contract:OwnedAssetRef={kind:'DataContract',domainId:'sales',id:'renewal-contract',version:'1.0.0',contentHash:'c'.repeat(64)}
const evidence={status:'available',authorized:false,dataAccessGranted:false} as const
const domains=(names:string[]):OwnedAssetFrame=>({...evidence,scope:'domains',domains:names,hasMore:false})
const inventory:Extract<OwnedAssetFrame,{scope:'inventory'}>={...evidence,scope:'inventory',domainId:'sales',items:[
 {ref:product,name:'续约产品',publication:{status:'PUBLISHED',releaseHash:'d'.repeat(64)}},
 {ref:draft,name:'续约产品',publication:{status:'NOT_PUBLISHED'}},
 {ref:contract,name:'续约契约',publication:{status:'NOT_APPLICABLE'}},
],hasMore:false}
function revision(ref:OwnedAssetRef):OwnedAssetFrame{
 if(ref.kind==='DataContract')return {...evidence,scope:'revision',ref,name:'续约契约',publication:{status:'NOT_APPLICABLE'},apiVersion:'v3.2.0',purpose:'每月续约',ports:[],schemas:[{name:'renewal',fields:[{name:'account_id',logicalType:'string'}],hasMore:false}],hasMore:false}
 return {...evidence,scope:'revision',ref,name:'续约产品',publication:ref.version==='1.0.0'?{status:'PUBLISHED',releaseHash:'d'.repeat(64)}:{status:'NOT_PUBLISHED'},apiVersion:'v1.1.0',ports:[{id:'monthly',name:'monthly',direction:'output'}],schemas:[],hasMore:false}
}
function carrier(){
 const listeners=new Set<{signal:AbortSignal;lost:()=>void;receive:(frame:OwnedAssetFrame)=>void}>()
 const follow:AuthorizedFollower<OwnedAssetFrame>=Object.assign(async function*(){yield {status:'unavailable'} as const},{
  observe(signal:AbortSignal,lost:()=>void,receive:(frame:OwnedAssetFrame)=>void){
   const handle={signal,lost,receive};listeners.add(handle)
   signal.addEventListener('abort',()=>listeners.delete(handle),{once:true})
  },
 })
 return {follow,emit:(f:OwnedAssetFrame)=>{for(const l of listeners)if(!l.signal.aborted)l.receive(f)},lost:()=>{for(const l of listeners)if(!l.signal.aborted)l.lost()},listeners}
}
function harness(){
 const scope=carrier(),lists=carrier(),detail=carrier(),calls:OwnedAssetQuery[]=[]
 const select=vi.fn((q:OwnedAssetQuery)=>{calls.push(q);return q.scope==='inventory'?lists.follow:detail.follow})
 return {scope,lists,detail,calls,select}
}
it('opens only a granted domain, distinguishes published and draft versions, and renders structured product and contract metadata',()=>{
 const h=harness()
 const ui=render(<DomainAssets followDomains={h.scope.follow} selectFollower={h.select}/>)
 expect(h.calls).toHaveLength(0)
 act(()=>h.scope.emit(domains(['sales','finance'])))
 expect(ui.getByRole('combobox',{name:'领域'})).toHaveProperty('value','sales')
 expect(h.calls).toEqual([{scope:'inventory',domainId:'sales'}])
 act(()=>h.lists.emit(inventory))
 const list=ui.getByRole('region',{name:'资产版本'})
 expect(within(list).getByRole('button',{name:'续约产品 · 1.0.0'})).toBeTruthy()
 expect(within(list).getByText('已发布')).toBeTruthy()
 expect(within(list).getByText('未发布')).toBeTruthy()
 expect(within(list).getByText('契约文档')).toBeTruthy()
 fireEvent.click(within(list).getByRole('button',{name:'续约产品 · 1.0.0'}))
 expect(h.calls.at(-1)).toEqual({scope:'revision',ref:product})
 act(()=>h.detail.emit(revision(product)))
 let view=within(ui.getByRole('region',{name:'资产版本详情'}))
 expect(view.getByText('已发布')).toBeTruthy()
 expect(view.getByText('monthly')).toBeTruthy()
 expect(view.getByRole('heading',{name:'输出端口'})).toBeTruthy()
 expect(view.getByText('发布证据')).toBeTruthy()
 fireEvent.click(within(list).getByRole('button',{name:'续约契约 · 1.0.0'}))
 expect(ui.queryByText('monthly')).toBeNull()
 act(()=>h.detail.emit(revision(contract)))
 view=within(ui.getByRole('region',{name:'资产版本详情'}))
 expect(view.getByRole('heading',{name:'契约结构'})).toBeTruthy()
 expect(view.getByText('account_id')).toBeTruthy()
 expect(view.getByText('string')).toBeTruthy()
 expect(ui.queryByRole('button',{name:/发布资产|使用数据|执行/})).toBeNull()
})
it('withdraws metadata after a lost/regranted domain and never restores a previously selected detail',()=>{
 const h=harness()
 const ui=render(<DomainAssets followDomains={h.scope.follow} selectFollower={h.select}/>)
 act(()=>h.scope.emit(domains(['sales'])))
 act(()=>h.lists.emit(inventory))
 fireEvent.click(ui.getByRole('button',{name:'续约产品 · 1.0.0'}))
 act(()=>h.detail.emit(revision(product)))
 expect(ui.getByText('monthly')).toBeTruthy()
 const oldDetail=[...h.detail.listeners][0]!,oldList=[...h.lists.listeners][0]!
 // Lost and restored in one React batch: lineage, not timing, decides what can remain.
 act(()=>{h.scope.lost();h.scope.emit(domains(['sales']))})
 expect(oldDetail.signal.aborted).toBe(true)
 expect(oldList.signal.aborted).toBe(true)
 expect(ui.queryByText('monthly')).toBeNull()
 act(()=>oldList.receive(inventory))
 expect(ui.queryByText('续约产品')).toBeNull()
 act(()=>h.lists.emit(inventory))
 expect(ui.queryByText('monthly')).toBeNull()
 expect(h.detail.listeners.size).toBe(0)
 act(()=>h.scope.emit({status:'unavailable'}))
 expect(ui.getByText('领域资产权限不可用。')).toBeTruthy()
 expect(ui.queryByText('续约产品')).toBeNull()
})
it('clears an open version on inventory loss or foreign detail and reauthorizes exact selected domain',()=>{
 const h=harness()
 const ui=render(<DomainAssets followDomains={h.scope.follow} selectFollower={h.select}/>)
 act(()=>h.scope.emit(domains(['sales','finance'])))
 act(()=>h.lists.emit(inventory))
 fireEvent.click(ui.getByRole('button',{name:'续约产品 · 1.0.0'}))
 act(()=>h.detail.emit(revision(product)))
 expect(ui.getByText('monthly')).toBeTruthy()
 // An inventory loss removes the detail even when the identical row returns.
 act(()=>{h.lists.lost();h.lists.emit(inventory)})
 expect(ui.queryByText('monthly')).toBeNull()
 expect(h.detail.listeners.size).toBe(0)
 fireEvent.click(ui.getByRole('button',{name:'续约产品 · 1.0.0'}))
 act(()=>h.detail.emit(revision(draft)))
 expect(ui.queryByText('monthly')).toBeNull()
 expect(ui.getByText('资产版本不可用。')).toBeTruthy()
 fireEvent.change(ui.getByRole('combobox',{name:'领域'}),{target:{value:'finance'}})
 expect(h.calls.at(-1)).toEqual({scope:'inventory',domainId:'finance'})
 expect(ui.queryByText('续约产品')).toBeNull()
})
