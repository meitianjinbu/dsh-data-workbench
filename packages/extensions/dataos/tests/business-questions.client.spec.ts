import {describe,expect,it} from 'vitest'
import {decodeBusinessQuestions,decodeBusinessAnswerRequest,decodeBusinessAnswer,sameBusinessQuestion} from '../src/business-questions.ts'
const question={requestId:'q1',demandId:'d1',projectId:'p1',title:'Renewal',question:'Which customers?',subjectRevision:3,subjectHash:'hash'}
const frame={status:'available',hasMore:false,items:[question]}
const command={requestId:'q1',subjectRevision:3,subjectHash:'hash',answer:'Sales customers',commandId:'cmd',idempotencyKey:'cmd'}
describe('business question wire boundary',()=>{
 it('projects only recipient question fields, never professional or personal response details',()=>{
  expect(decodeBusinessQuestions({...frame,items:[{...question,response:{answer:'private'},sessionId:'bp-session',evidence:'technical'}]})).toEqual(frame)
  expect(decodeBusinessQuestions({status:'available',items:[],hasMore:false})).toEqual({status:'available',items:[],hasMore:false})
 })
 it('rejects duplicates, malformed bindings, overflow and inconsistent overflow flags',()=>{
  for(const value of [{...frame,items:[question,question]},{...frame,items:[{...question,subjectRevision:0}]},{...frame,items:[{...question,projectId:''}]},{...frame,items:Array.from({length:51},(_,i)=>({...question,requestId:String(i)}))},{...frame,hasMore:true},{status:'unavailable'}])expect(decodeBusinessQuestions(value)).toBeUndefined()
 })
 it('binds an exact subject and strips no hidden command authority',()=>{
  expect(decodeBusinessAnswerRequest(command)).toEqual(command)
  for(const value of [{...command,answer:' '},{...command,subjectRevision:NaN},{...command,actorId:'someone-else'},{...command,roles:['BUSINESS']},{...command,answer:'x'.repeat(8001)}])expect(decodeBusinessAnswerRequest(value)).toBeUndefined()
  expect(sameBusinessQuestion(question,{...question,subjectHash:'new'})).toBe(false)
  expect(sameBusinessQuestion(question,{...question,projectId:'other'})).toBe(false)
  expect(decodeBusinessAnswer({requestId:'q1',status:'ANSWERED',authorized:false,response:{answer:'private'}},command)).toEqual({requestId:'q1',status:'ANSWERED',authorized:false})
  expect(decodeBusinessAnswer({requestId:'q2',status:'ANSWERED',authorized:false},command)).toBeUndefined()
  expect(decodeBusinessAnswer({requestId:'q1',status:'ANSWERED',authorized:true},command)).toBeUndefined()
 })
})
