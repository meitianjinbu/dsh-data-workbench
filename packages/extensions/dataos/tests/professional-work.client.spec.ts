import {describe,it,expect} from 'vitest'
import {decodeProfessionalWork,professionalWorkKey} from '../src/professional-work.ts'
const item={projectId:'p1',demandId:'d1',title:'订单数据',aggregateRevision:8,agreementHash:'a'.repeat(64),subjectHash:'b'.repeat(64),componentId:'c1',componentType:'DATASET',workScope:'DEVELOPMENT',action:'CREATE',ownerRole:'DATA_DEVELOPER',state:'HANDED_OFF',specificationJson:'{"name":"订单明细"}',developmentInputJson:null,dependencyIds:[],authorized:false}
const frame={status:'available',items:[item],hasMore:false}
describe('recipient component work wire boundary',()=>{
 it('accepts exact read-only handoff and derives the immutable identity',()=>{
  expect(decodeProfessionalWork(frame)).toEqual(frame)
  expect(professionalWorkKey(item)).not.toBe(professionalWorkKey({...item,projectId:'p2'}))
  expect(professionalWorkKey(item)).not.toBe(professionalWorkKey({...item,subjectHash:'c'.repeat(64)}))
 })
 it('rejects duplicate, malformed, oversized and mutating frames',()=>{
  for(const next of [{...frame,items:[item,item]},{...frame,items:[{...item,authorized:true}]},{...frame,items:[{...item,recipient:{actorId:'a'}}]},{...frame,items:[{...item,state:'COMPLETE'}]},{...frame,items:[{...item,specificationJson:'bad'}]},{...frame,items:[{...item,developmentInputJson:'x'.repeat(65537)}]},{...frame,items:[]}])expect(decodeProfessionalWork(next)).toBeUndefined()
  expect(decodeProfessionalWork({status:'unavailable'})).toEqual({status:'unavailable'})
 })
})
