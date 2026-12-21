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

it('accepts exact deployment HTTPS platform launch targets and rejects gateway or malformed launch descriptors',()=>{
 const platforms=[{id:'dw',platform:'DATAWORKS',label:'DataWorks 开发',url:'https://platform.test/workspace'},{id:'flink',platform:'FLINK',label:'Flink 运维',url:'https://stream.test/operations'}]
 const next={...frame,items:[{...item,platformTargets:platforms}]}
 expect(decodeProfessionalWork(next)).toEqual(next)
 expect(decodeProfessionalWork(next,false)).toBeUndefined()
 for(const platformTargets of [[{...platforms[0],url:'http://platform.test/'}],[{...platforms[0],url:'https://u:p@platform.test/'}],[{...platforms[0],url:'https://platform.test/?token=secret'}],[{...platforms[0],url:'https://platform.test/#secret'}],[{...platforms[0],platform:'ARBITRARY'}],[platforms[0],platforms[0]],[{...platforms[0],owner:'fake'}]])expect(decodeProfessionalWork({...frame,items:[{...item,platformTargets}]})).toBeUndefined()
})

it('limits native platform entries to trusted developer and operations responsibility roles',()=>{
 const target={id:'flink',platform:'FLINK',label:'Flink 运维',url:'https://platform.test/operations'}
 const ops={...item,ownerRole:'DATA_OPS',platformTargets:[target]}
 expect(decodeProfessionalWork({...frame,items:[ops]})).toMatchObject({items:[ops]})
 for(const ownerRole of ['BI_OWNER','DATA_BP','BUSINESS','DATA_OWNER']) {
  expect(decodeProfessionalWork({...frame,items:[{...ops,ownerRole}]})).toBeUndefined()
  expect(decodeProfessionalWork({...frame,items:[{...item,ownerRole}]})).toMatchObject({items:[{...item,ownerRole}]})
 }
})

it('accepts only a bounded role-only empty observation, never an implicit assignment',()=>{
 const empty={status:'available',items:[],hasMore:false,eligibleRoles:['DATA_DEVELOPER','DATA_OPS']}
 expect(decodeProfessionalWork(empty)).toEqual(empty)
 for(const next of [{...empty,eligibleRoles:[]},{...empty,eligibleRoles:['BUSINESS']},{...empty,eligibleRoles:['DATA_BP']},{...empty,eligibleRoles:['DATA_OPS','DATA_OPS']},{...empty,hasMore:true},{...empty,items:[item]},{...empty,projectIds:['p1']}])expect(decodeProfessionalWork(next)).toBeUndefined()
})
