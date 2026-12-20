import {describe,expect,it} from 'vitest'
import {initialToolOpen,investigationQuote,makeToolFocus,verifiedSuggestion,analysisQuote,publishedQuoteReference} from '../src/client/work-navigation.ts'
import type {PortView} from '../src/client/contract-view.ts'
const address='dsh-resource://dataos-port/d1/sales/orders/v1/'+'a'.repeat(64)+'/out/'+'b'.repeat(64)
const baseHash='c'.repeat(64),scope={sessionId:'s1',address,baseHash}
const document={kind:'DataContract',id:'c',version:'1',schema:[{name:'orders',properties:[{name:'amount',description:'sensitive definition'}]}]}
const view:PortView={productName:'Orders',port:{id:'out',description:'secret'},contractRef:{id:'c',version:'1',contentHash:baseHash},contract:document}
describe('authorized work presentation navigation',()=>{
 it('retains a user-addressed section suggestion and rejects stale scope',()=>{
  const request=makeToolFocus('s1',address,baseHash,'quality','r1')!
  expect(verifiedSuggestion(request,scope,document)).toEqual({id:'r1',section:'quality'})
  expect(verifiedSuggestion(request,{...scope,sessionId:'s2'},document)).toBeUndefined()
  expect(verifiedSuggestion(request,{...scope,baseHash:'d'.repeat(64)},document)).toBeUndefined()
  expect(verifiedSuggestion(request,{...scope,address:address.replace('/sales/','/finance/')},document)).toBeUndefined()
 })
 it('opens the explicitly requested section on a new visible tab only',()=>{
  const request=makeToolFocus('s1',address,baseHash,'quality','r1')!
  expect(initialToolOpen(request,scope,document,1,true)).toEqual({id:'r1',section:'quality'})
  expect(initialToolOpen(request,scope,document,0,true)).toBeUndefined()
  expect(initialToolOpen(request,scope,document,2,true)).toBeUndefined()
  expect(initialToolOpen(request,scope,document,1,false)).toBeUndefined()
  expect(initialToolOpen({dataosFocus:request.dataosFocus},scope,document,1,true)).toBeUndefined()
  expect(initialToolOpen({...request,dataosFocus:{...request.dataosFocus,mode:'active'}},scope,document,1,true)).toBeUndefined()
  expect(initialToolOpen(request,{...scope,sessionId:'s2'},document,1,true)).toBeUndefined()
 })
 it('never applies active navigation and validates exact published field',()=>{
  const request=makeToolFocus('s1',address,baseHash,'structure','r2')!
  const focus={...request.dataosFocus,mode:'active',pointer:'/schema/0/properties/0'}
  expect(verifiedSuggestion({dataosFocus:focus},scope,document)).toEqual({id:'r2',section:'structure',pointer:focus.pointer})
  expect(verifiedSuggestion({dataosFocus:{...focus,pointer:'/schema/0/properties/9'}},scope,document)).toBeUndefined()
  expect(verifiedSuggestion({dataosFocus:{...focus,section:'quality'}},scope,document)).toBeUndefined()
 })
 it('quotes only exact published reference, not business content or draft',()=>{
  const quote=investigationQuote(address,view,'/schema/0/properties/0')!
  expect(JSON.parse(quote)).toEqual({kind:'DataOSPublishedReference',address,contractId:'c',contractVersion:'1',baseHash,fieldPointer:'/schema/0/properties/0'})
  expect(quote).not.toContain('sensitive definition')
  expect(quote).not.toContain('secret')
  expect(publishedQuoteReference(address,view,'/schema/0/properties/0')).toEqual({text:quote,summary:{label:'字段 · v1',title:'Orders / out',detail:'契约 c · v1',body:'orders / amount'}})
  expect(publishedQuoteReference(address,view,'/wrong')).toBeUndefined()
  expect(investigationQuote(address,view,'/wrong')).toBeUndefined()
  expect(investigationQuote(address.replace('/out/','/other/'),view)).toBeUndefined()
 })
})

it('quotes only current-session investigation identifiers, never stale issues or private text',()=>{
 const work={demandId:'d1',projectId:'p1',sessionId:'s1',title:'Private title',status:'ANALYZING',revision:4}
 const snapshot={demandId:'d1',projectId:'p1',sessionId:'s1',revision:4,intent:{goal:'Private goal',scenarios:[],revision:1},issues:[{id:'i1',question:'Private question',status:'OPEN',stale:false,evidence:[],hasMoreEvidence:false},{id:'i2',question:'Old question',status:'OPEN',stale:true,evidence:[],hasMoreEvidence:false}],collaboration:[],hasMore:false,authorized:false as const}
 expect(JSON.parse(analysisQuote(work,snapshot,'s1','i1')!)).toEqual({kind:'DataOSAnalysisReference',demandId:'d1',projectId:'p1',sessionId:'s1',aggregateRevision:4,issueId:'i1',authorized:false})
 expect(analysisQuote(work,snapshot,'s1')).not.toContain('Private')
 expect(analysisQuote(work,snapshot,'s2','i1')).toBeUndefined()
 expect(analysisQuote(work,snapshot,'s1','i2')).toBeUndefined()
 expect(analysisQuote({...work,revision:5},snapshot,'s1')).toBeUndefined()
 expect(analysisQuote({...work,projectId:'other'},snapshot,'s1')).toBeUndefined()
})
