import {describe,expect,it} from 'vitest'
import {verifyCandidateList} from '../src/client/candidate-list.ts'
import type {PortRequest} from '../src/types.ts'
const h='a'.repeat(64),port:PortRequest={demandId:'d1',portId:'out',releaseHash:h,productRef:{kind:'DataProduct',domainId:'sales',id:'orders',version:'1',contentHash:h}}
const item={id:'candidate-1',contentHash:h,candidateHash:h}
const value={status:'available',projectId:'p1',demandId:'d1',baseHash:h,candidates:[item],hasMore:false,authorized:false}
describe('candidate discovery projection',()=>{
 it('accepts exact scoped metadata and strips non-projection content',()=>{
  expect(verifyCandidateList({...value,candidates:[{...item,document:'secret'}]},port,h)).toEqual(value)
 })
 it('rejects stale demand/base, duplicates, malformed hashes and excessive list',()=>{
  for(const invalid of [{...value,demandId:'other'},{...value,baseHash:'b'.repeat(64)},{...value,authorized:true},{...value,candidates:[item,item]},{...value,candidates:[{...item,contentHash:'invalid'}]},{...value,candidates:Array.from({length:21},(_,i)=>({...item,id:'c'+i}))}])expect(verifyCandidateList(invalid,port,h)).toBeUndefined()
 })
})
